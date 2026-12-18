package com.fluxo.music.mobile;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.DefaultMediaNotificationProvider;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;
import java.util.LinkedHashSet;
import java.util.Collections;

@androidx.media3.common.util.UnstableApi
public class PlaybackService extends MediaSessionService {
    static volatile PlaybackService instance;
    ExoPlayer player;
    private MediaSession session;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String error = "";
    private long sleepAt;
    private long bufferingSince;
    private int retries;
    private int playbackGeneration;
    private boolean recovering;
    private boolean sleepEnd;
    private boolean radio;
    private boolean radioOffline;
    private boolean radioLoading;
    private int radioGeneration;
    private long radioRetryAt;
    private String radioError = "";
    private JSONObject radioSeed = new JSONObject();
    private final LinkedHashSet<String> radioSeen = new LinkedHashSet<>();
    private final LinkedHashSet<String> radioExcluded = new LinkedHashSet<>();
    private android.net.ConnectivityManager connectivity;
    private android.net.ConnectivityManager.NetworkCallback networkCallback;
    private int ticks;
    private android.media.audiofx.Equalizer equalizer;
    private int eqPreset;
    private final AudioMeter meter = new AudioMeter();
    private AudioFocusController audioFocus;
    private boolean ticking;
    private boolean pausedByFocus;
    private long persistedAt;
    private String notice = "";
    private long noticeAt;
    private final PlaybackWatchdog watchdog = new PlaybackWatchdog();
    private float userVolume = 1;
    private boolean ducking;

    @Override public void onCreate() {
        super.onCreate();
        AudioDiagnostics.init(this); AudioDiagnostics.record("service", "created");
        audioFocus = new AudioFocusController(this, handler, () -> {
            pausedByFocus = false; playbackGeneration++; radioGeneration++; radioLoading = false; recovering = false; bufferingSince = 0;
            player.pause(); player.stop(); error = "Audio pausado pelo sistema. Toque para continuar.";
            handler.removeCallbacks(tick); ticking = false; persist(); publish();
        }, active -> { ducking = active; if (player != null) player.setVolume(userVolume * (active ? .2f : 1)); },
        () -> player != null && player.getPlayWhenReady(),
        () -> { pausedByFocus = true; player.pause(); persist(); publish(); },
        () -> {
            if (!pausedByFocus) return;
            pausedByFocus = false;
            if (sleepAt > 0 && System.currentTimeMillis() >= sleepAt) { sleepAt = 0; audioFocus.release("timer_expired"); persist(); publish(); return; }
            watchdog.resetStall(); player.play();
        });
        var http = new DefaultHttpDataSource.Factory().setUserAgent(StreamResolver.AGENT)
            .setConnectTimeoutMs(10000).setReadTimeoutMs(15000).setAllowCrossProtocolRedirects(false);
        var source = new ResolvingDataSource.Factory(new DefaultDataSource.Factory(this, http), spec -> {
            if (!"fluxo".equals(spec.uri.getScheme())) return spec;
            String page = spec.uri.getQueryParameter("url");
            try {
                String local = LibraryStore.get(this).playbackUri(spec.uri.getQueryParameter("id"), page);
                if (local != null) return spec.withUri(Uri.parse(local));
            } catch (Exception failure) { AudioDiagnostics.record("offline_store", "lookup_failed"); }
            if (page == null || page.isEmpty()) throw new java.io.IOException("Arquivo local indisponivel. Importe novamente.");
            return spec.withUri(Uri.parse(StreamResolver.resolve(page)));
        });
        var renderers = new androidx.media3.exoplayer.DefaultRenderersFactory(this) {
            @Override protected androidx.media3.exoplayer.audio.AudioSink buildAudioSink(
                android.content.Context context, boolean floatOutput, boolean playbackParams) {
                return new androidx.media3.exoplayer.audio.DefaultAudioSink.Builder(context)
                    .setAudioProcessors(new androidx.media3.common.audio.AudioProcessor[]{new androidx.media3.exoplayer.audio.TeeAudioProcessor(meter)})
                    .setEnableFloatOutput(false).setEnableAudioOutputPlaybackParameters(playbackParams).build();
            }
        };
        player = new ExoPlayer.Builder(this, renderers)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(source))
            .setLoadControl(new DefaultLoadControl.Builder().setBufferDurationsMs(15000, 50000, 600, 1800).build())
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), false)
            .setHandleAudioBecomingNoisy(true).setWakeMode(C.WAKE_MODE_NETWORK).build();
        var activity = android.app.PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
            android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
        Player sessionPlayer = new ForwardingPlayer(player) {
            @Override public void play() { requestPlayback("media_session"); }
            @Override public void setPlayWhenReady(boolean play) { if (play) requestPlayback("media_session"); else command("pause", 0, 0); }
            @Override public void pause() { command("pause", 0, 0); }
            @Override public void setVolume(float volume) { command("volume", volume, 0); }
            @Override public void stop() { command("pause", 0, 0); PlaybackService.this.player.stop(); }
        };
        session = new MediaSession.Builder(this, sessionPlayer).setSessionActivity(activity).build();
        var notification = new DefaultMediaNotificationProvider.Builder(this)
            .setChannelId("fluxo_playback").setChannelName(R.string.playback_channel).setNotificationId(1001).build();
        setMediaNotificationProvider(notification);
        // Direct plugin calls do not bind a MediaController. Register the session explicitly
        // so Media3 owns the foreground service and its system media notification.
        addSession(session);
        connectivity = (android.net.ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);
        networkCallback = new android.net.ConnectivityManager.NetworkCallback() {
            @Override public void onLost(android.net.Network network) { AudioDiagnostics.record("network", "lost"); }
            @Override public void onAvailable(android.net.Network network) {
                AudioDiagnostics.record("network", "available");
                handler.post(() -> {
                    if (recovering && player.getPlayWhenReady()) retryPlayback(playbackGeneration);
                    if (radio && !radioOffline) { radioRetryAt = 0; refillRadio(); }
                });
            }
        };
        connectivity.registerDefaultNetworkCallback(networkCallback);
        player.addListener(new Player.Listener() {
            @Override public void onPlayWhenReadyChanged(boolean play, int reason) {
                AudioDiagnostics.record("player", "play_intent", "playWhenReady", play, "reason", reason);
                if (!play && pausedByFocus) { watchdog.resetStall(); handler.removeCallbacks(tick); ticking = false; persist(); }
                else if (!play) { watchdog.resetStall(); audioFocus.release("player_paused"); playbackGeneration++; radioGeneration++; radioLoading = false; recovering = false; handler.removeCallbacks(tick); ticking = false; persist(); }
                else if (!ticking) { ticking = true; handler.post(tick); }
                if (!play && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM) {
                    sleepEnd = false; player.setPauseAtEndOfMediaItems(false); publish();
                }
            }
            @Override public void onAudioSessionIdChanged(int audioSessionId) { configureEqualizer(audioSessionId); }
            @Override public void onEvents(Player ignored, Player.Events events) {
                if (player.getPlaybackState() == Player.STATE_ENDED && audioFocus.allowed()) { audioFocus.release("queue_ended"); player.pause(); }
                if (player.getPlayWhenReady() && player.getPlaybackState() == Player.STATE_BUFFERING) {
                    if (bufferingSince == 0) bufferingSince = android.os.SystemClock.elapsedRealtime();
                } else bufferingSince = 0;
                if (player.getPlaybackState() == Player.STATE_READY && audioFocus.allowed()) { error = ""; recovering = false; }
                if (!player.getPlayWhenReady()) recovering = false;
                refillRadio();
                // The queue is rebuilt (one JSON parse per item) only when it really changed;
                // the page keeps the last queue it received and merges the lighter state.
                publish(events.contains(Player.EVENT_TIMELINE_CHANGED));
            }
            @Override public void onMediaItemTransition(@Nullable MediaItem item, int reason) {
                AudioDiagnostics.record("player", "track_change", "reason", reason, "index", player.getCurrentMediaItemIndex());
                watchdog.resetStall();
                error = "";
                retries = 0;
                playbackGeneration++;
                recovering = false;
                if (sleepEnd && reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) {
                    player.pause(); sleepEnd = false;
                }
                refillRadio();
                persist();
                // Resolve the next item ahead of time, without starting another audio player.
                int next = player.getNextMediaItemIndex();
                if (next != C.INDEX_UNSET && audioFocus.allowed() && getSharedPreferences("runtime", 0).getBoolean("prefetchNext", true)
                    && !getSharedPreferences("runtime", 0).getString("performanceMode", "balanced").equals("battery")) {
                    String url = track(player.getMediaItemAt(next)).optString("url");
                    if (track(player.getMediaItemAt(next)).optString("localUri").isEmpty())
                        FluxoAudioPlugin.IO.execute(() -> { try { StreamResolver.resolve(url); } catch (Exception ignored) {} });
                }
            }
            @Override public void onPlayerError(PlaybackException failure) {
                AudioDiagnostics.record("player", "error", "reason", failure.errorCode, "name", failure.getErrorCodeName(),
                    "index", player.getCurrentMediaItemIndex(), "state", player.getPlaybackState());
                recoverPlayback();
            }
        });
        instance = this;
        try {
            var prefs = getSharedPreferences("player", MODE_PRIVATE);
            setRadioExclusions(new JSONArray(prefs.getString("radioExcluded", "[]")));
            eqPreset = prefs.getInt("equalizer", 0);
            player.setRepeatMode(prefs.getInt("repeat", 0));
            player.setShuffleModeEnabled(prefs.getBoolean("shuffle", false));
            player.setPlaybackSpeed(prefs.getFloat("speed", 1));
            userVolume = Math.max(0, Math.min(1, prefs.getFloat("volume", 1))); player.setVolume(userVolume);
            JSONArray saved = new JSONArray(prefs.getString("queue", "[]"));
            long savedPosition = prefs.getLong("position", 0);
            if (saved.length() > 0) {
                setQueue(saved, Math.min(prefs.getInt("index", 0), saved.length() - 1), false);
                player.seekTo(savedPosition);
            }
        } catch (Exception ignored) {}
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!audioFocus.allowed() || !player.getPlayWhenReady()) { ticking = false; return; }
            if (sleepAt > 0 && System.currentTimeMillis() >= sleepAt) { AudioDiagnostics.record("timer", "expired"); player.pause(); sleepAt = 0; }
            if (sleepEnd && player.getPlaybackState() == Player.STATE_ENDED) { player.pause(); sleepEnd = false; }
            long now = android.os.SystemClock.elapsedRealtime(), position = player.getCurrentPosition();
            if (watchdog.progressed(player.isPlaying(), position)) retries = 0;
            if (player.getPlayWhenReady() && bufferingSince > 0 && !recovering && now - bufferingSince > 45000) {
                AudioDiagnostics.record("recovery", "buffering_timeout", "milliseconds", now - bufferingSince); recoverPlayback();
            } else if (!recovering && watchdog.stalled(now, player.isPlaying(), position)) {
                AudioDiagnostics.record("recovery", "stalled", "milliseconds", PlaybackWatchdog.STALL_MS, "index", player.getCurrentMediaItemIndex()); recoverPlayback();
            } else if (!recovering && player.getPlaybackState() == Player.STATE_IDLE && player.getCurrentMediaItem() != null) {
                // The user wants audio and focus is held, yet the player is idle: the track never started.
                AudioDiagnostics.record("recovery", "idle_with_intent", "index", player.getCurrentMediaItemIndex()); recoverPlayback();
            }
            if (radio && ticks % 20 == 0) refillRadio();
            publish(false);
            ticks++;
            // Time based: background ticks are 4 s apart, so a count would risk losing ~40 s of position.
            if (now - persistedAt >= 10000) { persistedAt = now; persist(false); }
            handler.postDelayed(this, FluxoAudioPlugin.visible ? 750 : 4000);
        }
    };
    private final Runnable sleepTask = () -> { if (sleepAt > 0 && System.currentTimeMillis() >= sleepAt) { cancelHold(); sleepAt = 0; AudioDiagnostics.record("timer", "expired"); player.pause(); persist(); publish(); } };

    private void recoverPlayback() {
        MediaItem item = player.getCurrentMediaItem();
        if (!audioFocus.allowed() || !player.getPlayWhenReady() || item == null) return;
        AudioDiagnostics.record("recovery", "started", "count", retries, "token", playbackGeneration);
        boolean local = !track(item).optString("localUri").isEmpty();
        if (local || retries >= 3) {
            recovering = false;
            if (skipUnplayable(local)) return;
            error = local ? "O arquivo baixado esta indisponivel. Baixe ou importe novamente."
                : "Nao foi possivel retomar o audio. Verifique a conexao e tente novamente.";
            audioFocus.release("recovery_failed"); player.pause(); publish(); return;
        }
        retries++;
        recovering = true;
        error = "";
        watchdog.attempt(player.getCurrentPosition());
        int token = playbackGeneration;
        // Keep the foreground media session in BUFFERING while a URL is renewed.
        StreamResolver.invalidate(track(item).optString("url"));
        player.prepare();
        handler.postDelayed(() -> retryPlayback(token), retries * 1500L);
        publish();
    }

    /** True while the active network can really reach the internet; unknown counts as offline. */
    private boolean online() {
        try {
            android.net.Network network = connectivity.getActiveNetwork();
            android.net.NetworkCapabilities caps = network == null ? null : connectivity.getNetworkCapabilities(network);
            return caps != null && caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch (RuntimeException failure) { return false; }
    }

    /**
     * A track that cannot play after its retries must not silence the rest of the queue. Skip it, but
     * only while the network is fine (an outage would only burn through the queue) and only a few
     * times in a row; real progress on a later track refills that allowance.
     */
    private boolean skipUnplayable(boolean local) {
        if (!player.hasNextMediaItem() || !(local || online()) || !watchdog.takeSkip()) return false;
        AudioDiagnostics.record("recovery", "skipped_track", "count", watchdog.skips(), "index", player.getCurrentMediaItemIndex());
        String title = track(player.getCurrentMediaItem()).optString("title", "");
        notice = title.isEmpty() ? "Faixa indisponivel. Pulei para a proxima." : "Nao consegui tocar \"" + (title.length() > 60 ? title.substring(0, 60) : title) + "\". Pulei para a proxima.";
        noticeAt = android.os.SystemClock.elapsedRealtime();
        watchdog.attempt(0); retries = 0; error = "";
        player.seekToNextMediaItem(); player.prepare();
        publish(); return true;
    }

    private void retryPlayback(int token) {
        if (token != playbackGeneration || !audioFocus.allowed() || !recovering || !player.getPlayWhenReady()) { AudioDiagnostics.record("recovery", "cancelled", "token", token); return; }
        long position = player.getCurrentPosition();
        player.stop(); player.seekTo(position); player.prepare();
        recovering = false; bufferingSince = android.os.SystemClock.elapsedRealtime();
    }

    void stopRadio() {
        radio = false; radioLoading = false; radioError = ""; radioGeneration++;
        if (player != null) for (int i = player.getMediaItemCount() - 1; i > player.getCurrentMediaItemIndex(); i--)
            if (track(player.getMediaItemAt(i)).optBoolean("radioGenerated")) player.removeMediaItem(i);
        publish();
    }

    void startRadio(JSONObject seed, boolean local) throws Exception {
        if (local) {
            JSONArray files = LibraryStore.get(this).list(); boolean alternative = false;
            for (int i = 0; i < files.length(); i++) {
                JSONObject file = files.getJSONObject(i);
                boolean sameUrl = !seed.optString("url").isEmpty() && seed.optString("url").equals(file.optString("url"));
                if (file.optString("status").equals("ready") && !file.optString("id").equals(seed.optString("id")) && !sameUrl && !excluded(file)) alternative = true;
            }
            if (!alternative) throw new IllegalArgumentException("Adicione outra musica baixada e permitida no radio.");
        }
        JSONObject now = player.getCurrentMediaItem() == null ? new JSONObject() : track(player.getCurrentMediaItem());
        boolean same = now.optString("id").equals(seed.optString("id"));
        if (same && (player.getPlaybackState() == Player.STATE_READY || player.getPlaybackState() == Player.STATE_BUFFERING)) {
            stopRadio(); requestPlayback("radio_user");
        } else setQueue(new JSONArray().put(seed), 0, true);
        radio = true; radioOffline = local; radioSeed = new JSONObject(seed.toString());
        radioSeen.clear();
        for (int i = 0; i < player.getMediaItemCount(); i++) remember(track(player.getMediaItemAt(i)));
        radioRetryAt = 0; radioError = "";
        player.setRepeatMode(Player.REPEAT_MODE_OFF); player.setShuffleModeEnabled(false);
        refillRadio(); publish();
    }

    private boolean excluded(JSONObject track) {
        return radioExcluded.contains(track.optString("id")) || (!track.optString("url").isEmpty() && radioExcluded.contains(track.optString("url")));
    }

    void setRadioExclusions(JSONArray tracks) throws Exception {
        radioExcluded.clear();
        for (int i = 0; i < Math.min(tracks.length(), 500); i++) {
            JSONObject track = tracks.optJSONObject(i); if (track == null) continue;
            radioExcluded.add(track.optString("id"));
            if (!track.optString("url").isEmpty()) radioExcluded.add(track.optString("url"));
        }
        getSharedPreferences("player", MODE_PRIVATE).edit().putString("radioExcluded", tracks.toString()).apply();
        if (radio) {
            for (int i = player.getMediaItemCount() - 1; i > player.getCurrentMediaItemIndex(); i--)
                if (track(player.getMediaItemAt(i)).optBoolean("radioGenerated") && excluded(track(player.getMediaItemAt(i)))) player.removeMediaItem(i);
            radioRetryAt = 0; refillRadio(); publish();
        }
    }

    private void remember(JSONObject track) {
        radioSeen.add(track.optString("id"));
        String url = track.optString("url"); if (!url.isEmpty()) radioSeen.add(url);
        while (radioSeen.size() > 600) radioSeen.remove(radioSeen.iterator().next());
    }

    private void refillRadio() {
        if (!audioFocus.allowed() || !player.getPlayWhenReady() || !radio || radioLoading || player.getMediaItemCount() - player.getCurrentMediaItemIndex() > (radioOffline ? 1 : 3)
            || System.currentTimeMillis() < radioRetryAt) return;
        MediaItem current = player.getCurrentMediaItem();
        if (current == null) { stopRadio(); return; }
        JSONObject seed = track(current);
        int token = radioGeneration;
        boolean local = radioOffline;
        radioLoading = true;
        FluxoAudioPlugin.IO.execute(() -> {
            JSONArray candidates = new JSONArray(); String failure = "";
            try {
                candidates = local ? LibraryStore.get(this).list() : StreamResolver.related(seed);
            } catch (Exception e) { failure = StreamResolver.readable(e); }
            JSONArray batch = candidates; String message = failure;
            handler.post(() -> {
                if (token != radioGeneration || instance != this) return;
                if (!audioFocus.allowed() || !player.getPlayWhenReady() || !radio) { radioLoading = false; publish(); return; }
                radioError = message;
                ArrayList<JSONObject> eligible = new ArrayList<>();
                for (int i = 0; i < batch.length(); i++) {
                    JSONObject candidate = batch.optJSONObject(i);
                    if (candidate == null || excluded(candidate) || (local && !candidate.optString("status").equals("ready"))) continue;
                    if (candidate.optString("id").equals(seed.optString("id"))) continue;
                    if (radioSeen.contains(candidate.optString("id")) || (!candidate.optString("url").isEmpty() && radioSeen.contains(candidate.optString("url")))) continue;
                    eligible.add(candidate);
                }
                if (local && eligible.isEmpty()) {
                    radioSeen.clear(); remember(seed);
                    for (int i = 0; i < batch.length(); i++) {
                        JSONObject candidate = batch.optJSONObject(i);
                        if (candidate != null && !excluded(candidate) && candidate.optString("status").equals("ready") && !candidate.optString("id").equals(seed.optString("id"))) eligible.add(candidate);
                    }
                }
                Collections.shuffle(eligible);
                int added = 0;
                for (JSONObject candidate : eligible) {
                    if (radioSeen.contains(candidate.optString("id")) || excluded(candidate)) continue;
                    boolean queued = false;
                    for (int i = player.getCurrentMediaItemIndex(); i < player.getMediaItemCount(); i++) {
                        JSONObject present = track(player.getMediaItemAt(i));
                        if (present.optString("id").equals(candidate.optString("id")) || (!present.optString("url").isEmpty() && present.optString("url").equals(candidate.optString("url")))) { queued = true; break; }
                    }
                    if (queued) continue;
                    remember(candidate);
                    try { candidate.put("radioGenerated", true); } catch (Exception ignored) {}
                    player.addMediaItem(item(candidate));
                    if (++added == 6) break;
                }
                if (added == 0) {
                    radioError = message.isEmpty() ? (local ? "Adicione mais musicas baixadas para continuar o radio." : "Sem novas recomendacoes. Tente renovar o radio.") : message;
                    radioRetryAt = System.currentTimeMillis() + 60000;
                } else {
                    radioError = "";
                    int trim = player.getCurrentMediaItemIndex() - 2;
                    if (trim > 0) player.removeMediaItems(0, trim);
                    if (player.getPlaybackState() == Player.STATE_ENDED && player.getPlayWhenReady()) {
                        player.seekToNextMediaItem(); player.prepare(); player.play();
                    }
                }
                radioLoading = false;
                persist(); publish();
            });
        });
    }

    static JSONObject track(MediaItem item) {
        try { return new JSONObject(item.mediaMetadata.extras.getString("track", "{}")); }
        catch (Exception ignored) { return new JSONObject(); }
    }

    private void configureEqualizer(int audioSessionId) {
        if (equalizer != null) { equalizer.release(); equalizer = null; }
        if (audioSessionId == C.AUDIO_SESSION_ID_UNSET) return;
        try {
            equalizer = new android.media.audiofx.Equalizer(0, audioSessionId);
            applyEqualizer();
        } catch (RuntimeException ignored) { equalizer = null; }
    }
    private void applyEqualizer() {
        if (equalizer == null) return;
        try {
            short[] range = equalizer.getBandLevelRange();
            for (short band = 0; band < equalizer.getNumberOfBands(); band++) {
                int hz = equalizer.getCenterFreq(band) / 1000;
                int gain = switch (eqPreset) {
                    case 1 -> hz < 250 ? 450 : hz > 2000 ? -100 : 0;
                    case 2 -> hz >= 500 && hz <= 4000 ? 300 : -150;
                    case 3 -> hz > 3000 ? 350 : hz < 250 ? -100 : 0;
                    default -> 0;
                };
                equalizer.setBandLevel(band, (short)Math.max(range[0], Math.min(range[1], gain)));
            }
            equalizer.setEnabled(eqPreset != 0);
        } catch (RuntimeException ignored) {}
    }

    static MediaItem item(JSONObject track) {
        String url = track.optString("url");
        Uri uri = new Uri.Builder().scheme("fluxo").authority("audio")
            .appendQueryParameter("id", track.optString("id")).appendQueryParameter("url", url).build();
        Bundle extras = new Bundle();
        extras.putString("track", track.toString());
        var metadata = new MediaMetadata.Builder().setTitle(track.optString("title", "Sem titulo"))
            .setArtist(track.optString("artist", "Arquivo local")).setExtras(extras);
        String image = track.optString("thumbnail");
        if (image.startsWith("https://") || image.startsWith("file://")) metadata.setArtworkUri(Uri.parse(image));
        return new MediaItem.Builder().setMediaId(track.optString("id", url)).setUri(uri).setMediaMetadata(metadata.build()).build();
    }

    void updateMetadata(JSONObject source, String title, String artist) throws Exception {
        for (int i = 0; i < player.getMediaItemCount(); i++) {
            MediaItem old = player.getMediaItemAt(i); JSONObject track = track(old);
            if (!LibrarySync.sameTrack(track, source)) continue;
            track.put("title", title).put("artist", artist); Bundle extras = new Bundle(old.mediaMetadata.extras);
            extras.putString("track", track.toString());
            player.replaceMediaItem(i, old.buildUpon().setMediaMetadata(old.mediaMetadata.buildUpon().setTitle(title).setArtist(artist).setExtras(extras).build()).build());
        }
        if (radioSeed != null && LibrarySync.sameTrack(radioSeed, source)) radioSeed.put("title", title).put("artist", artist);
        persist(); publish();
    }

    void setQueue(JSONArray queue, int index, boolean play) throws Exception {
        stopRadio(); playbackGeneration++; recovering = false; retries = 0; watchdog.clear();
        if (queue.length() == 0) { player.pause(); player.clearMediaItems(); persist(); return; }
        ArrayList<MediaItem> items = new ArrayList<>();
        for (int i = 0; i < queue.length(); i++) items.add(item(queue.getJSONObject(i)));
        error = "";
        player.setMediaItems(items, Math.max(0, Math.min(index, items.size() - 1)), 0);
        if (play && !items.isEmpty()) requestPlayback("queue_user");
        persist();
    }

    JSONObject state() { return state(true); }
    JSONObject state(boolean includeQueue) {
        JSONObject data = new JSONObject();
        try {
            if (includeQueue) { JSONArray queue = new JSONArray(); for (int i = 0; i < player.getMediaItemCount(); i++) queue.put(track(player.getMediaItemAt(i))); data.put("queue", queue); }
            data.put("index", player.getCurrentMediaItemIndex());
            data.put("playing", player.isPlaying()).put("playWhenReady", player.getPlayWhenReady());
            data.put("buffering", player.getPlaybackState() == Player.STATE_BUFFERING);
            data.put("position", player.getCurrentPosition() / 1000.0);
            data.put("duration", Math.max(0, player.getDuration()) / 1000.0);
            data.put("buffered", Math.max(0, player.getBufferedPosition()) / 1000.0);
            data.put("shuffle", player.getShuffleModeEnabled()).put("repeat", player.getRepeatMode());
            data.put("canNext", player.hasNextMediaItem() || radio);
            data.put("speed", player.getPlaybackParameters().speed).put("sleepAt", sleepAt).put("error", error);
            data.put("volume", userVolume).put("ducking", ducking);
            data.put("focusState", audioFocus.allowed() ? "held" : "none").put("focusHold", pausedByFocus);
            data.put("notice", android.os.SystemClock.elapsedRealtime() - noticeAt < 8000 ? notice : "");
            data.put("sleepEnd", sleepEnd).put("recovering", recovering).put("retries", retries);
            data.put("radio", radio).put("radioOffline", radioOffline).put("radioLoading", radioLoading)
                .put("radioError", radioError).put("radioSeed", radioSeed);
            data.put("eqPreset", eqPreset).put("eqAvailable", equalizer != null);
            JSONArray levels = new JSONArray();
            for (float value : meter.levels) levels.put(player.isPlaying() && FluxoAudioPlugin.meterEnabled ? value : 0);
            data.put("levels", levels);
        } catch (Exception ignored) {}
        return data;
    }

    private void cancelHold() { pausedByFocus = false; if (audioFocus != null) audioFocus.cancelHold(); }

    private void requestPlayback(String source) {
        cancelHold(); playbackGeneration++; recovering = false; error = ""; watchdog.clear();
        if (player.getMediaItemCount() == 0) return;
        if (player.getPlaybackState() == Player.STATE_ENDED) player.seekTo(player.getCurrentMediaItemIndex(), 0);
        if (!audioFocus.acquire(source)) { error = "Nao foi possivel obter foco de audio. Abra o app e tente novamente."; player.pause(); publish(); return; }
        player.prepare(); player.play();
    }

    void command(String action, double value, int index) {
        AudioDiagnostics.record("command", Set.of("play", "pause", "next", "previous", "seek", "jump", "remove", "move", "clear", "shuffle", "repeat", "speed", "volume", "sleep", "radio-stop", "radio-retry", "equalizer", "remove-played", "clear-upcoming", "deduplicate-upcoming", "refresh").contains(action) ? action : "unknown", "count", player.getMediaItemCount());
        switch (action) {
            case "refresh": publish(); return;
            case "play": retries = 0; requestPlayback("play_user"); break;
            case "pause": cancelHold(); audioFocus.release("pause_user"); playbackGeneration++; radioGeneration++; radioLoading = false; recovering = false; player.pause(); break;
            case "next": player.seekToNextMediaItem(); if (radio) { radioRetryAt = 0; refillRadio(); } break;
            case "previous": player.seekToPrevious(); break;
            case "seek": if (Double.isFinite(value)) { long duration = player.getDuration(); long position = (long)(Math.max(0, value) * 1000); player.seekTo(duration > 0 ? Math.min(duration, position) : position); } break;
            case "jump": if (index >= 0 && index < player.getMediaItemCount()) { player.seekTo(index, 0); requestPlayback("jump_user"); } break;
            case "remove": if (index >= 0 && index < player.getMediaItemCount()) { player.removeMediaItem(index); if (player.getMediaItemCount() == 0) { command("clear", 0, 0); return; } } break;
            case "move": if (index >= 0 && index < player.getMediaItemCount() && value >= 0 && value < player.getMediaItemCount()) player.moveMediaItem(index, (int)value); break;
            case "clear": cancelHold(); audioFocus.release("clear_user"); stopRadio(); playbackGeneration++; recovering = false; retries = 0; error = ""; player.pause(); player.clearMediaItems(); sleepAt = 0; sleepEnd = false; player.setPauseAtEndOfMediaItems(false); break;
            case "remove-played": player.removeMediaItems(0, player.getCurrentMediaItemIndex()); break;
            case "clear-upcoming": stopRadio(); if (player.getMediaItemCount() > 0) player.removeMediaItems(player.getCurrentMediaItemIndex() + 1, player.getMediaItemCount()); break;
            case "deduplicate-upcoming": {
                Set<String> ids = new HashSet<>(); Set<String> urls = new HashSet<>();
                int currentIndex = player.getCurrentMediaItemIndex();
                for (int i = currentIndex; i < player.getMediaItemCount(); i++) {
                    JSONObject entry = track(player.getMediaItemAt(i));
                    String id = entry.optString("id"), url = entry.optString("url");
                    boolean duplicate = (!id.isEmpty() && ids.contains(id)) || (!url.isEmpty() && urls.contains(url));
                    if (duplicate && i > currentIndex) { player.removeMediaItem(i--); continue; }
                    if (!id.isEmpty()) ids.add(id); if (!url.isEmpty()) urls.add(url);
                }
                break;
            }
            case "shuffle": player.setShuffleModeEnabled(value == 1); break;
            case "repeat": player.setRepeatMode(Math.max(0, Math.min(2, (int)value))); break;
            case "speed": player.setPlaybackSpeed((float)Math.max(0.5, Math.min(2, value))); break;
            case "volume": if (Double.isFinite(value)) { userVolume = (float)Math.max(0, Math.min(1, value)); player.setVolume(userVolume * (ducking ? .2f : 1)); } break;
            case "sleep": sleepEnd = value == -1; player.setPauseAtEndOfMediaItems(sleepEnd); sleepAt = value <= 0 ? 0 : System.currentTimeMillis() + (long)(value * 60000); handler.removeCallbacks(sleepTask); if (sleepAt > 0) handler.postDelayed(sleepTask, Math.max(1, sleepAt - System.currentTimeMillis())); break;
            case "radio-stop": stopRadio(); break;
            case "radio-retry": radioRetryAt = 0; refillRadio(); break;
            case "equalizer": eqPreset = Math.max(0, Math.min(3, (int)value)); applyEqualizer(); break;
        }
        persist();
        publish();
        if (action.equals("clear")) handler.post(() -> { if (player.getMediaItemCount() == 0 && !audioFocus.allowed()) stopSelf(); });
    }

    void persist() { persist(true); }
    void persist(boolean includeQueue) {
        if (player == null) return;
        var editor = getSharedPreferences("player", MODE_PRIVATE).edit();
        if (includeQueue) editor.putString("queue", state().optJSONArray("queue").toString());
        editor.putInt("index", player.getCurrentMediaItemIndex()).putLong("position", player.getCurrentPosition())
            .putInt("equalizer", eqPreset).putInt("repeat", player.getRepeatMode())
            .putBoolean("shuffle", player.getShuffleModeEnabled()).putFloat("speed", player.getPlaybackParameters().speed)
            .putFloat("volume", userVolume).apply();
    }
    void publish() { publish(true); }
    void publish(boolean includeQueue) { if (FluxoAudioPlugin.visible) FluxoAudioPlugin.emit("state", state(includeQueue)); }
    @Nullable @Override public MediaSession onGetSession(MediaSession.ControllerInfo controller) { return session; }
    @Override public void onTaskRemoved(Intent rootIntent) { if (player.getMediaItemCount() == 0 || (!isPlaybackOngoing() && !player.getPlayWhenReady() && !pausedByFocus)) stopSelf(); }
    @Override public void onDestroy() {
        AudioDiagnostics.record("service", "destroyed"); audioFocus.release("service_destroyed");
        persist(); handler.removeCallbacksAndMessages(null); instance = null;
        if (connectivity != null && networkCallback != null) connectivity.unregisterNetworkCallback(networkCallback);
        if (equalizer != null) equalizer.release();
        player.release(); session.release(); super.onDestroy();
    }
}
