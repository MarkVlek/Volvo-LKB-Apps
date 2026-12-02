import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ScreensaverService } from './screensaver.service';
import { HarmonyConfigService } from './harmony-config.service';
import { AnalyticsService } from './analytics.service';

describe('ScreensaverService', () => {

  let calls: string[];
  let channelCallback: any;
  let originalLoader: any;
  let noteInteraction: jasmine.Spy;

  function makeService(config: { screensaverOverlayId: any, screensaverEnabled?: boolean }) {
    calls = [];
    (window as any).Loader = {
      createCustomZone: (name: string, l: number, t: number, w: number, h: number,
        persistent: boolean, behind: boolean, media?: string) =>
        calls.push('create ' + (media ? 'overlay ' + media : 'video') + (behind ? ' BEHIND' : '')),
      openMediaInCustomZone: (id: string) => calls.push('play ' + id),
      deleteCustomZone: () => calls.push('delete'),
      joinChannel: (id: string, channel: string, cb: any) => channelCallback = cb,
    };
    noteInteraction = jasmine.createSpy('noteInteraction');
    TestBed.configureTestingModule({
      providers: [
        ScreensaverService,
        { provide: HarmonyConfigService, useValue: { screensaverEnabled: true, ...config } },
        { provide: AnalyticsService, useValue: { noteInteraction } },
      ]
    });
    const service = TestBed.inject(ScreensaverService);
    service.init();
    return service;
  }

  const ssVideo = (id: string) => channelCallback('overlay', 'InteractiveCloseButtonChannel', 'ss-video:' + id);
  const ssDismiss = () => channelCallback('overlay', 'InteractiveCloseButtonChannel', 'ss-dismiss');

  /** A screensaver that is up and playing the overlay's video 11. */
  function startPlaying() {
    const service = makeService({ screensaverOverlayId: '22' });
    service.start();
    ssVideo('11');
    calls = [];
    return service;
  }

  beforeEach(() => originalLoader = (window as any).Loader);
  afterEach(() => (window as any).Loader = originalLoader);

  it('opens an empty video zone, the overlay on top of it, and plays the video the overlay names', () => {
    const service = makeService({ screensaverOverlayId: '22' });
    service.start();
    expect(calls).toEqual(['create video', 'create overlay 22']);
    ssVideo('11');
    expect(calls).toEqual(['create video', 'create overlay 22', 'play 11']);
  });

  it('exposes the channel callback on window under the name it reports to the player', () => {
    makeService({ screensaverOverlayId: '22' });
    expect((window as any)[channelCallback.name]).toBe(channelCallback);
    expect(channelCallback.name).toBe('lkbScreensaverChannelMessage');
  });

  it('removes both zones on ss-dismiss and starts the new visitor\'s session', () => {
    startPlaying();
    ssDismiss();
    expect(calls).toEqual(['delete', 'delete']);
    expect(noteInteraction).toHaveBeenCalledTimes(1);

    ssDismiss();
    expect(calls).toEqual(['delete', 'delete']);
  });

  it('dismisses if a tap ever reaches the app while the screensaver is up', () => {
    startPlaying();
    document.dispatchEvent(new Event('pointerdown'));
    expect(calls).toEqual(['delete', 'delete']);
  });

  it('ignores other channel messages', () => {
    startPlaying();
    channelCallback('nav', 'InteractiveCloseButtonChannel', 'Close');
    channelCallback('x', 'OtherChannel', 'ss-dismiss');
    channelCallback('x', 'OtherChannel', 'ss-video:33');
    expect(calls).toEqual([]);
  });

  it('plays only the first video the overlay names', () => {
    startPlaying();
    ssVideo('11');
    ssVideo('33');
    expect(calls).toEqual([]);
  });

  it('removes the screensaver when the overlay has no video, without starting a session', () => {
    const service = makeService({ screensaverOverlayId: '22' });
    service.start();
    calls = [];
    ssVideo('');
    expect(calls).toEqual(['delete', 'delete']);
    expect(noteInteraction).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('pointerdown'));
    expect(calls).toEqual(['delete', 'delete']);
  });

  it('removes the screensaver if no video arrives within 10 s (e.g. the navigation menu\'s overlay)', fakeAsync(() => {
    const service = makeService({ screensaverOverlayId: '22' });
    service.start();
    calls = [];
    tick(9999);
    expect(calls).toEqual([]);
    tick(1);
    expect(calls).toEqual(['delete', 'delete']);
    ssVideo('33');
    expect(calls).toEqual(['delete', 'delete']);
  }));

  it('stops waiting once the video arrives or the screensaver is dismissed', fakeAsync(() => {
    const service = makeService({ screensaverOverlayId: '22' });
    service.start();
    ssVideo('11');
    calls = [];
    tick(10000);
    expect(calls).toEqual([]);

    ssDismiss();
    service.start();
    ssDismiss();
    calls = [];
    tick(10000);
    expect(calls).toEqual([]);
  }));

  it('ignores ss-video while no screensaver is up', () => {
    makeService({ screensaverOverlayId: '22' });
    ssVideo('33');
    expect(calls).toEqual([]);
  });

  it('does nothing without an overlay', () => {
    makeService({ screensaverOverlayId: '' }).start();
    expect(calls).toEqual([]);
  });

  it('does nothing when the screensaver is switched off', () => {
    makeService({ screensaverOverlayId: '22', screensaverEnabled: false }).start();
    expect(calls).toEqual([]);
  });
});
