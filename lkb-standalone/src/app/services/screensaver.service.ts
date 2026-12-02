import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { HarmonyConfigService } from './harmony-config.service';
import { AnalyticsService } from './analytics.service';

/** The channel and messages the LKB screensaver overlay (`lkb-screensaver-overlay`) speaks: it
 *  announces its video with `ss-video:<id>` (empty = none) when it boots, and sends `ss-dismiss`
 *  on any tap. The navigation menu's `screensaver-overlay` only sends `ss-dismiss`. */
const CHANNEL = 'InteractiveCloseButtonChannel';
const SS_DISMISS = 'ss-dismiss';
const SS_VIDEO_PREFIX = 'ss-video:';

/** How long the app waits for the overlay to name its video before giving up. */
const VIDEO_WAIT_MS = 10000;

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
 * The video is chosen in the overlay, not here (one place, so one overlay instance can serve many
 * screens). The video zone stays empty until the overlay names its video; if it has none (or never
 * answers), both zones are removed and the screen just stays on the start screen. Without an
 * overlay the screensaver is not started, because nothing could dismiss a full-screen video.
 */
@Injectable({ providedIn: 'root' })
export class ScreensaverService implements OnDestroy {

  private active = false;
  private joined = false;
  /** Pending while the overlay has not named its video yet; only its first answer counts. */
  private videoWait: any = null;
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
      const lower = payload.toLowerCase();
      if (lower === SS_DISMISS) this.dismiss();
      else if (lower.indexOf(SS_VIDEO_PREFIX) === 0) this.onOverlayVideo(payload.slice(SS_VIDEO_PREFIX.length).trim());
    };
    Object.defineProperty(onMessage, 'name', { value: CALLBACK_NAME });
    (window as any)[CALLBACK_NAME] = onMessage;

    this.safe('join channel', loader => loader.joinChannel(CLIENT_ID, CHANNEL, onMessage));
  }

  start(): void {
    const overlayId = this.harmonyConfig.screensaverOverlayId;
    if (this.active || !overlayId || !this.harmonyConfig.screensaverEnabled) return;

    this.active = true;
    console.log('[screensaver] start, overlay ' + overlayId);
    // Front zones stack in creation order: video first, the overlay on top of it. The video zone
    // must exist before the overlay although it has nothing to play yet — created later it would
    // cover the overlay, and nothing could dismiss it.
    this.safe('create video zone', loader => loader.createCustomZone(SS_ZONE, 0, 0, 100, 100, false, false));
    this.videoWait = setTimeout(() => {
      console.warn('[screensaver] the overlay named no video within ' + VIDEO_WAIT_MS / 1000 + ' s — screensaver removed.');
      this.removeZones();
    }, VIDEO_WAIT_MS);
    this.safe('create overlay zone', loader =>
      loader.createCustomZone(SS_OVERLAY_ZONE, 0, 0, 100, 100, false, false, overlayId));
  }

  /** `ss-video:<id>` from the overlay: play it; empty = it has no video. Only the first answer counts. */
  private onOverlayVideo(id: string): void {
    if (!this.active || this.videoWait === null) return;
    clearTimeout(this.videoWait);
    this.videoWait = null;
    if (!id) {
      console.warn('[screensaver] the overlay has no Screensaver Video — screensaver removed.');
      this.removeZones();
      return;
    }
    console.log('[screensaver] play video ' + id);
    this.safe('play video', loader =>
      loader.openMediaInCustomZone(id, SS_ZONE, true, 'IMMEDIATE_STOP_CURRENT_MEDIA'));
  }

  private dismiss(): void {
    if (!this.active) return;
    console.log('[screensaver] dismissed');
    this.removeZones();
    // The waking tap landed on the overlay, not on the app, so the app never saw it. It is the
    // new visitor's first touch: start their session now.
    this.analytics.noteInteraction();
  }

  private removeZones(): void {
    this.active = false;
    clearTimeout(this.videoWait);
    this.videoWait = null;
    this.safe('delete overlay zone', loader => loader.deleteCustomZone(SS_OVERLAY_ZONE));
    this.safe('delete video zone', loader => loader.deleteCustomZone(SS_ZONE));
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
