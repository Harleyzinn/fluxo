#!/usr/bin/env python3
"""Writes firebase.database.rules.json for the shared session (Sala).

Every client signs in anonymously, so auth.uid identifies a person:
- the host (rooms/$room/hostUid) owns the room, its queue and settings;
- members (rooms/$room/users/<uid>) chat, react, vote and send requests;
- a guest becomes a member only after the host accepts its entry request;
- each person writes only their own user entry, entry request and votes.
Rooms stop accepting writes 24 h after creation, except deletion.
Anyone signed in who knows a room code can read that room (names included):
a guest has to see the room before the host lets it in, and RTDB reads cascade.
Run: python3 tools/firebase-rules.py
"""
import json
import pathlib

ROOM = "root.child('rooms').child($roomId)"
AUTHED = "auth != null"
HOST = f"{ROOM}.child('hostUid').val() === auth.uid"
MEMBER = f"{ROOM}.child('users').child(auth.uid).exists()"
ALIVE = f"{ROOM}.child('createdAt').val() + 86400000 > now"


def setting(name):
    return f"{ROOM}.child('settings').child('{name}').val() === true"


GUEST_PLAYBACK = f"({MEMBER} && ({setting('controlsEnabled')} || {setting('allowGuestPlayPause')} || {setting('allowGuestSeek')} || {setting('allowGuestSkip')}))"
GUEST_QUEUE = f"({MEMBER} && ({setting('controlsEnabled')} || {setting('allowGuestSkip')}))"
NAME = "newData.isString() && newData.val().length > 0 && newData.val().length <= 20"


def short_string(limit):
    return f"newData.isString() && newData.val().length <= {limit}"


def fields(spec):
    out = {key: {'.validate': rule} for key, rule in spec.items()}
    out['$other'] = {'.validate': False}
    return out


def host_or(extra=None):
    rule = f"{AUTHED} && {ALIVE} && ({HOST}"
    if extra:
        rule += f" || {extra}"
    return rule + ")"


# Member-created child under a list: create by members, change or delete by the host.
def member_list(spec, sender_check=True):
    item = fields(spec)
    item['.write'] = f"{AUTHED} && {ALIVE} && (({MEMBER} || {HOST}) && !data.exists() || {HOST})"
    return {'$itemId': item}


room = {
    '.read': f"{AUTHED} && $roomId.matches(/^[A-Z0-9]{{4}}$/)",
    # Creating (only a new code, as its host) and deleting (host, or anyone once expired).
    '.write': (
        f"{AUTHED} && $roomId.matches(/^[A-Z0-9]{{4}}$/) && ("
        f"(!data.exists() && newData.child('hostUid').val() === auth.uid) || "
        f"(data.exists() && !newData.exists() && (data.child('hostUid').val() === auth.uid || data.child('createdAt').val() + 86400000 < now))"
        ")"
    ),
    '.validate': "newData.hasChildren(['createdAt', 'updatedAt', 'hostUid'])",
    'hostUid': {'.validate': "newData.isString() && newData.val() === auth.uid"},
    'createdAt': {'.validate': "newData.isNumber() && newData.val() <= now + 60000"},
    'updatedAt': {'.write': host_or(GUEST_PLAYBACK), '.validate': 'newData.isNumber()'},
    'metaUpdatedAt': {'.write': host_or(GUEST_PLAYBACK), '.validate': 'newData.isNumber()'},
    'state': {'.write': host_or(GUEST_PLAYBACK), '.validate': "newData.isString() && newData.val().matches(/^(playing|paused)$/)"},
    'time': {'.write': host_or(GUEST_PLAYBACK), '.validate': 'newData.isNumber() && newData.val() >= 0'},
    'track': {'.write': host_or(GUEST_QUEUE), '.validate': True},
    'queue': {'.write': host_or(GUEST_QUEUE), '.validate': True},
    'played': {'.write': host_or(), '.validate': True},
    'eq': {'.write': host_or(), '.validate': True},
    'pinnedTrackKey': {'.write': host_or(), '.validate': short_string(40)},
    'settings': dict(fields({name: 'newData.isBoolean()' for name in [
        'controlsEnabled', 'queueVisible', 'directQueueEnabled', 'sessionRadioEnabled', 'videoEnabled',
        'skipVotingEnabled', 'hostCanSkipVote', 'allowGuestPlayPause', 'allowGuestSeek', 'allowGuestSkip',
        'requestsMuted', 'priorityQueueEnabled', 'reactionsEnabled']}), **{'.write': host_or()}),
    'users': {
        '$uid': dict(fields({
            'name': NAME,
            'isReady': 'newData.isBoolean()',
            # Only the room's host may carry the host flag.
            'isHost': f"newData.isBoolean() && (newData.val() === false || {ROOM}.child('hostUid').val() === $uid || newData.parent().parent().parent().child('hostUid').val() === $uid)",
        }), **{
            # Your own entry once the host accepted you (or you are the host); the host may remove anyone.
            '.write': (
                f"{AUTHED} && ((auth.uid === $uid && ({HOST} || !newData.exists() || "
                f"{ROOM}.child('entryRequests').child($uid).child('status').val() === 'accepted' || data.exists())) || "
                f"({HOST} && !newData.exists()))"
            ),
        }),
    },
    'entryRequests': {
        '$uid': dict(fields({
            'name': NAME,
            # A guest can only ask; only the host can accept or refuse.
            'status': f"newData.isString() && newData.val().matches(/^(pending|accepted|rejected)$/) && (newData.val() === 'pending' || {HOST})",
        }), **{
            '.write': f"{AUTHED} && {ALIVE} && (auth.uid === $uid || {HOST})",
        }),
    },
    'directQueue': member_list({
        'track': True, 'sender': NAME, 'createdAt': 'newData.isNumber()', 'system': 'newData.isBoolean()'}),
    'musicRequests': member_list({
        'track': True, 'sender': NAME, 'message': short_string(240),
        'status': f"newData.isString() && newData.val().matches(/^(pending|accepted|rejected)$/) && (newData.val() === 'pending' || {HOST})"}),
    'chat': member_list({
        'sender': NAME, 'text': "newData.isString() && newData.val().length > 0 && newData.val().length <= 500",
        'createdAt': 'newData.isNumber()', 'system': 'newData.isBoolean()'}),
    'reactions': member_list({
        'type': "newData.isString() && newData.val().matches(/^(fire|heart|laugh|sad|replay)$/)",
        'emoji': short_string(8), 'sender': NAME, 'trackKey': short_string(40),
        'trackTitle': short_string(160), 'createdAt': 'newData.isNumber()'}),
    'skipVotes': {
        '.write': host_or(),
        '$uid': dict(fields({'name': NAME, 'votedAt': 'newData.isNumber()'}), **{
            '.write': f"{AUTHED} && {ALIVE} && auth.uid === $uid && ({MEMBER} || {HOST})"}),
    },
    'queueVotes': {
        '.write': host_or(),
        '$trackKey': {
            '$uid': dict(fields({'name': NAME, 'votedAt': 'newData.isNumber()'}), **{
                '.write': f"{AUTHED} && {ALIVE} && auth.uid === $uid && ({MEMBER} || {HOST})"}),
        },
    },
    '$other': {'.validate': False},
}

rules = {'rules': {'.read': False, '.write': False, 'rooms': {'$roomId': room}}}
path = pathlib.Path(__file__).resolve().parent.parent / 'firebase.database.rules.json'
path.write_text(json.dumps(rules, indent=2, ensure_ascii=False) + '\n')
print('wrote', path)
