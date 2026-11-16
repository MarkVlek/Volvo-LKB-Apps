import { TestBed } from '@angular/core/testing';
import { ScreensaverService } from './screensaver.service';
import { HarmonyConfigService } from './harmony-config.service';
import { AnalyticsService } from './analytics.service';

describe('ScreensaverService', () => {

  let calls: string[];
  let channelCallback: any;
  let originalLoader: any;
  let noteInteraction: jasmine.Spy;

  function makeService(config: { screensaverVideoId: any, screensaverOverlayId: any, screensaverEnabled?: boolean }) {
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

  beforeEach(() => originalLoader = (window as any).Loader);
  afterEach(() => (window as any).Loader = originalLoader);

  it('puts the video and then the overlay on top as front zones', () => {
    const service = makeService({ screensaverVideoId: '11', screensaverOverlayId: '22' });
    service.start();
    expect(calls).toEqual(['create video', 'play 11', 'create overlay 22']);
  });

  it('exposes the channel callback on window under the name it reports to the player', () => {
    makeService({ screensaverVideoId: '11', screensaverOverlayId: '22' });
    expect((window as any)[channelCallback.name]).toBe(channelCallback);
    expect(channelCallback.name).toBe('lkbScreensaverChannelMessage');
  });

  it('removes both zones on ss-dismiss and starts the new visitor\'s session', () => {
    const service = makeService({ screensaverVideoId: '11', screensaverOverlayId: '22' });
    service.start();
    calls = [];
    channelCallback('overlay', 'InteractiveCloseButtonChannel', 'ss-dismiss');
    expect(calls).toEqual(['delete', 'delete']);
    expect(noteInteraction).toHaveBeenCalledTimes(1);

    channelCallback('overlay', 'InteractiveCloseButtonChannel', 'ss-dismiss');
    expect(calls).toEqual(['delete', 'delete']);
  });

  it('dismisses if a tap ever reaches the app while the screensaver is up', () => {
    const service = makeService({ screensaverVideoId: '11', screensaverOverlayId: '22' });
    service.start();
    calls = [];
    document.dispatchEvent(new Event('pointerdown'));
    expect(calls).toEqual(['delete', 'delete']);
  });

  it('ignores other channel messages', () => {
    const service = makeService({ screensaverVideoId: '11', screensaverOverlayId: '22' });
    service.start();
    calls = [];
    channelCallback('nav', 'InteractiveCloseButtonChannel', 'Close');
    channelCallback('x', 'OtherChannel', 'ss-dismiss');
    expect(calls).toEqual([]);
  });

  it('does nothing without a video, and without an overlay', () => {
    makeService({ screensaverVideoId: '', screensaverOverlayId: '22' }).start();
    expect(calls).toEqual([]);
    TestBed.resetTestingModule();
    makeService({ screensaverVideoId: '11', screensaverOverlayId: '' }).start();
    expect(calls).toEqual([]);
  });

  it('does nothing when the screensaver is switched off, even with a video and overlay set', () => {
    makeService({ screensaverVideoId: '11', screensaverOverlayId: '22', screensaverEnabled: false }).start();
    expect(calls).toEqual([]);
  });
});
