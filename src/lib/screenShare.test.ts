import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseScreenShareData,
  serializeScreenShareData,
  formatScreenShareLabel,
  computeScreenShareBox,
  isScreenShareSignal,
  collectActiveRemoteShares,
  getScreenShareErrorMessage,
} from './screenShare';
import type { WhiteboardElement } from '../types';

test('serializeScreenShareData and parseScreenShareData round-trip cleanly', () => {
  const raw = serializeScreenShareData({
    shareId: 'share_abc',
    presenterId: 'user_1',
    presenterName: 'Pilot 1',
    label: 'YouTube - Tactical Briefing',
    active: true,
    startedAt: 1700000000000,
  });

  const parsed = parseScreenShareData(raw);
  assert.ok(parsed);
  assert.equal(parsed.shareId, 'share_abc');
  assert.equal(parsed.presenterId, 'user_1');
  assert.equal(parsed.presenterName, 'Pilot 1');
  assert.equal(parsed.label, 'YouTube - Tactical Briefing');
  assert.equal(parsed.active, true);
  assert.equal(parsed.startedAt, 1700000000000);
});

test('parseScreenShareData rejects malformed or missing metadata safely', () => {
  assert.equal(parseScreenShareData(undefined), null);
  assert.equal(parseScreenShareData('not-json'), null);
  assert.equal(parseScreenShareData(JSON.stringify({ shareId: '' })), null);
});

test('formatScreenShareLabel cleans browser internal track IDs and truncates long titles', () => {
  assert.equal(formatScreenShareLabel(''), 'Geteilter Browser-Tab');
  assert.equal(formatScreenShareLabel('web-contents-media-stream://42:7'), 'Geteilter Browser-Tab');
  assert.equal(formatScreenShareLabel('window:12345:0'), 'Geteilter Browser-Tab');
  assert.equal(formatScreenShareLabel('Wetterradar Deutschland'), 'Wetterradar Deutschland');
  const longTitle = 'A'.repeat(60);
  const formatted = formatScreenShareLabel(longTitle);
  assert.ok(formatted.endsWith('…'));
  assert.ok(formatted.length <= 46);
});

test('computeScreenShareBox centers 16:9 tile in viewport respecting pan and zoom', () => {
  const box = computeScreenShareBox({ width: 1440, height: 900 }, { x: 100, y: 50 }, 1, 16 / 9);
  assert.equal(box.width, 691);
  assert.equal(box.height, Math.round(691 / (16 / 9)) + 34);
  // Center of canvas viewport at zoom=1 is (720-100, 450-50) = (620, 400)
  assert.ok(Math.abs(box.x + box.width / 2 - 620) <= 1);
  assert.ok(Math.abs(box.y + box.height / 2 - 400) <= 1);
});

test('isScreenShareSignal strictly distinguishes screen channel from regular voice/video WebRTC signals', () => {
  assert.equal(isScreenShareSignal({ type: 'offer', sdp: 'v=0' }), false);
  assert.equal(isScreenShareSignal({ candidate: { candidate: 'a' } }), false);
  assert.equal(isScreenShareSignal({ channel: 'screen', shareId: 's1', type: 'screen_request' }), true);
  assert.equal(isScreenShareSignal({ channel: 'screen', shareId: 's1', type: 'offer', sdp: 'v=0' }), true);
  assert.equal(isScreenShareSignal({ channel: 'screen', shareId: '', type: 'offer', sdp: 'v=0' }), false);
});

test('collectActiveRemoteShares returns only active screen_share elements from other users', () => {
  const baseEl: Omit<WhiteboardElement, 'id' | 'type' | 'text'> = {
    x: 0,
    y: 0,
    width: 640,
    height: 394,
    color: '#0F172A',
    strokeWidth: 2,
    createdBy: 'u2',
    creatorName: 'Briefing Lead',
    updatedAt: 1,
  };

  const elements: Record<string, WhiteboardElement> = {
    mine: {
      ...baseEl,
      id: 'mine',
      type: 'screen_share',
      text: serializeScreenShareData({
        shareId: 's_mine',
        presenterId: 'me',
        presenterName: 'Me',
        label: 'My Tab',
        active: true,
        startedAt: 1,
      }),
    },
    remoteActive: {
      ...baseEl,
      id: 'remoteActive',
      type: 'screen_share',
      text: serializeScreenShareData({
        shareId: 's_remote',
        presenterId: 'other',
        presenterName: 'Instructor',
        label: 'YouTube Demo',
        active: true,
        startedAt: 2,
      }),
    },
    remoteEnded: {
      ...baseEl,
      id: 'remoteEnded',
      type: 'screen_share',
      text: serializeScreenShareData({
        shareId: 's_ended',
        presenterId: 'other',
        presenterName: 'Instructor',
        label: 'Old Tab',
        active: false,
        startedAt: 3,
      }),
    },
    rect: {
      ...baseEl,
      id: 'rect',
      type: 'rect',
      text: '',
    },
  };

  const shares = collectActiveRemoteShares(elements, 'me');
  assert.equal(shares.length, 1);
  assert.equal(shares[0].elementId, 'remoteActive');
  assert.equal(shares[0].data.shareId, 's_remote');
});

test('getScreenShareErrorMessage returns null on user cancel and German guidance on unsupported/blocked contexts', () => {
  assert.equal(getScreenShareErrorMessage({ name: 'NotAllowedError' }), null);
  assert.equal(getScreenShareErrorMessage({ name: 'AbortError' }), null);
  assert.match(getScreenShareErrorMessage({ name: 'NotSupportedError' }) || '', /HTTPS/i);
  assert.match(getScreenShareErrorMessage({ name: 'SecurityError' }) || '', /Browser-Tab/i);
});
