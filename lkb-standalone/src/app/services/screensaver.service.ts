import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { HarmonyConfigService } from './harmony-config.service';
import { AnalyticsService } from './analytics.service';

/** The channel and message the shared `screensaver-overlay` template speaks (it is reused unchanged
 *  from custom/volvo/explorer-navigation-menu-v2). */
const CHANNEL = 'InteractiveCloseButtonChannel';
const SS_DISMISS = 'ss-dismiss';

/** The player invokes channel callbacks as window[callback.name], so the name must be fixed —
 *  a minified build would otherwise rename the function. */
const CALLBACK_NAME = 'lkbScreensaverChannelMessage';

const rnd = String(Math.random()).slice(2);
const CLIENT_ID = 'VolvoLkbScreensaver' + rnd;
const SS_ZONE = 'VolvoLkbScreensaverZone' + rnd;
const SS_OVERLAY_ZONE = 'VolvoLkbScreensaverOverlayZone' + rnd;

/**
 * ScreensaverService
 *
 * Same design as the Volvo navigation menu (explorer-navigation-menu-v2, SPEC decisions 14/18),
 * for the same reason: on these players a BEHIND zone never receives touches, and a FRONT zone
 * covers the HTML and gives no "tapped" callback. So the screensaver is two FRONT zones created
 * on top of the app — the player plays the video in the first, and the transparent
 * `screensaver-overlay` template in the second catches any tap and sends `ss-dismiss`. Deleting
 * both zones reveals the app, which was already reset to the start screen underneath.
 *
 * Without a video nothing changes (the idle reset works as before); without an overlay the
 * screensaver is not started, because nothing could dismiss a full-screen video.
 */
@Injectable({ providedIn: 'root' })
export class ScreensaverService implements OnDestroy {

  private active = false;
  private joined = false;
  private readonly onAppTap = () => this.dismiss();
  private readonly tapEvents = ['pointerdown', 'touchstart'];

  constructor(
    private zone: NgZone,
    private harmonyConfig: HarmonyConfigService,
    private analytics: AnalyticsService,
  ) {
    // Fallback: if a tap ever reaches the app while the screensaver is up (e.g. the overlay failed
    // to load), treat it as a dismiss so the video can never get stuck over the app.
    this.zone.runOutsideAngular(() => {
      this.tapEvents.forEach(name => document.addEventListener(name, this.onAppTap, true));
    });
  }

  ngOnDestroy(): void {
    this.tapEvents.forEach(name => document.removeEventListener(name, this.onAppTap, true));
  }

  /** Join the channel once the player has started the template. Called from AppComponent. */
  init(): void {
    if (this.joined) return;
    this.joined = true;

    const onMessage = (senderId: string, channelName: string, payload: any) => {
      if (channelName !== CHANNEL || typeof payload !== 'string') return;
      if (payload.toLowerCase() === SS_DISMISS) this.dismiss();
    };
    Object.defineProperty(onMessage, 'name', { value: CALLBACK_NAME });
    (window as any)[CALLBACK_NAME] = onMessage;

    this.safe('join channel', loader => loader.joinChannel(CLIENT_ID, CHANNEL, onMessage));
  }

  start(): void {
    const videoId = this.harmonyConfig.screensaverVideoId;
    const overlayId = this.harmonyConfig.screensaverOverlayId;
    if (this.active || !videoId || !this.harmonyConfig.screensaverEnabled) return;
    if (!overlayId) {
      console.warn('[screensaver] Screensaver Video is set but Screensaver Overlay Template is not — '
        + 'nothing could dismiss it, so it is not started.');
      return;
    }

    this.active = true;
    console.log('[screensaver] start, video ' + videoId + ', overlay ' + overlayId);
    // Front zones stack in creation order: video first, the overlay on top of it.
    this.safe('create video zone', loader => loader.createCustomZone(SS_ZONE, 0, 0, 100, 100, false, false));
    this.safe('play video', loader =>
      loader.openMediaInCustomZone(videoId, SS_ZONE, true, 'IMMEDIATE_STOP_CURRENT_MEDIA'));
    this.safe('create overlay zone', loader =>
      loader.createCustomZone(SS_OVERLAY_ZONE, 0, 0, 100, 100, false, false, overlayId));
  }

  private dismiss(): void {
    if (!this.active) return;
    this.active = false;
    console.log('[screensaver] dismissed');
    this.safe('delete overlay zone', loader => loader.deleteCustomZone(SS_OVERLAY_ZONE));
    this.safe('delete video zone', loader => loader.deleteCustomZone(SS_ZONE));
    // The waking tap landed on the overlay, not on the app, so the app never saw it. It is the
    // new visitor's first touch: start their session now.
    this.analytics.noteInteraction();
  }

  private safe(what: string, call: (loader: any) => void): void {
    try {
      const loader = (window as any).Loader;
      if (!loader) return;
      call(loader);
    } catch (e) {
      console.error('[screensaver] could not ' + what, e);
    }
  }
}
