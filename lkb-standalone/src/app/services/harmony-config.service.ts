import { Injectable } from '@angular/core';

/**
 * HarmonyConfigService
 *
 * Replaces the original ConfigService dependency for the LKB module.
 * Reads all player/dealer configuration from the Harmony CMS window.Loader API,
 * which is populated from the mframe.json template parameter definitions.
 *
 * In development (when window.Loader is not available) sensible defaults are used
 * so the app can be run locally with `ng serve` against a mock API.
 */
@Injectable({ providedIn: 'root' })
export class HarmonyConfigService {

  public params: Record<string, string> = {};
  private screensaverVideo: any = null;
  private screensaverOverlay: any = null;

  /** Resolves once the Harmony params have been read (immediately in dev, without a player). */
  public readonly loaded: Promise<void>;
  private markLoaded: () => void = () => { };

  constructor() {
    this.loaded = new Promise<void>(resolve => this.markLoaded = resolve);
    this.loadFromLoader();
  }

  private loadFromLoader(): void {
    // window.Loader is injected by the Harmony player runtime
    const loader = (window as any).Loader;

    if (!loader) {
      console.warn('[HarmonyConfigService] window.Loader not available — using dev defaults.');
      this.params = this.devDefaults();
      this.markLoaded();
      return;
    }

    try {
      loader.getComponents().then((components) => {
        function p(componentName, paramName) {
          try {
            var result = components.filter(function (component) {
              return component.name === componentName;
            })[0];
            if (paramName)
              result = result.params.filter(function (param) {
                return param.name === paramName;
              })[0].value;
            return result;
          } catch (e) {
            console.error('Could not find component "' + componentName + '" and/or param "' + paramName + '"');
            throw e;
          }
        }

        this.params = {
          InventoryApiUrl: p('Inventory Settings', 'InventoryApiUrl'),
          DealerId: p('Fallback Settings', 'DealerId'),
          LkbBranchName: p('Inventory Settings', 'LkbBranchName'),
          SearchableBranchNames: p('Inventory Settings', 'LkbBranchName'),
          InterestRate: p('Fallback Settings', 'InterestRate'),
          AllBrandsAvailable: p('Inventory Settings', 'AllBrandsAvailable').toString(),
          WaykeApiToken: p('Inventory Settings', 'WaykeApiToken'),
          NameFilters: p('Inventory Settings', 'DealershipNameFilters'),
        };

        // Read separately from p(): that helper throws on a missing component/param, which would
        // abort this callback and skip loader.ready() entirely. Shipping a new main.js against a
        // stale mframe.json is an easy mistake given the manual copy step, so an absent analytics
        // param must degrade to the default rather than break the template.
        try {
          this.params['SessionIdleTimeout'] =
            p('Analytics Settings', 'SessionIdleTimeout').toString();
        } catch {
          console.warn('[HarmonyConfigService] SessionIdleTimeout not found in mframe — using the default.');
        }

        // Same defensive read for the screensaver: a stale mframe without these params just means
        // no screensaver and no countdown, never a broken template.
        try {
          // Media ids are kept exactly as Harmony gives them (not stringified), the way the Volvo
          // navigation menu passes them to the player.
          this.screensaverVideo = p('Screensaver Settings', 'ScreensaverVideo')[0] ?? null;
          this.screensaverOverlay = p('Screensaver Settings', 'ScreensaverOverlayTemplate')[0] ?? null;
          this.params['IdleCountdownSeconds'] = String(p('Screensaver Settings', 'IdleCountdownSeconds'));
        } catch {
          console.warn('[HarmonyConfigService] Screensaver Settings not found in mframe — no screensaver.');
        }
        // Read on its own: an mframe from before this switch existed must keep its screensaver on.
        try {
          this.params['ScreensaverEnabled'] = String(p('Screensaver Settings', 'ScreensaverEnabled'));
        } catch {
          // Missing switch = enabled (the default).
        }

        this.markLoaded();
        loader.ready();
      });
    } catch (e) {
      // A player IS present, its Loader just misbehaved. The dev defaults name a real dealership,
      // so applying them here would put that dealer's cars on someone else's screen — which is
      // exactly what must never happen. No configuration means no inventory.
      console.error('[HarmonyConfigService] Loader failed — no inventory will be shown.', e);
      this.params = {};
    }
  }

  // ── Parameter accessors ───────────────────────────────────────────────────

  /** Base URL for the Wayke/cloud inventory API endpoint. */
  get inventoryApiUrl(): string {
    return this.params['InventoryApiUrl'] ?? '';
  }

  /** Dealer/branch ID used for insurance API calls. */
  get dealerId(): string {
    return this.params['DealerId'] ?? '';
  }
  set dealerId(value: string) {
    this.params['DealerId'] = value;
  }
  /** Branch name used to suppress multi-location labels when single branch. */
  get lkbBranchName(): string {
    return this.params['LkbBranchName'] ?? '';
  }

  /** Branch name used to suppress multi-location labels when single branch. */
  get searchableBranchNames(): string {
    return this.params['SearchableBranchNames'] ?? '';
  }
  set searchableBranchNames(value: string) {
    this.params['SearchableBranchNames'] = value;
  }

  /** Annual interest rate (%) used as fallback for the finance calculator. */
  get interestRate(): number {
    return parseFloat(this.params['InterestRate'] ?? '7.95');
  }

  /** Whether to show the multi-brand toggle and manufacturer filter. */
  get allBrandsAvailable(): boolean {
    return (this.params['AllBrandsAvailable'] ?? 'false').toLowerCase() === 'true';
  }

  /** Dealer name replacements */
  get locationFilters(): string[] {
    let filterParam = this.params['NameFilters'];
    if (Array.isArray(filterParam)) return filterParam;
    else return [];
  }

  /**
   * Wayke API authentication token.
   */
  get waykeApiToken(): string {
    return this.params['WaykeApiToken'] ?? '';
  }

  /**
   * Seconds of inactivity before the analytics session is closed; the next touch starts a new one.
   * 0 disables idle sessions. Falls back to 180 for any missing or unparsable value, so analytics
   * configuration can never stop the app from running.
   */
  get sessionIdleTimeoutSeconds(): number {
    const parsed = parseInt(this.params['SessionIdleTimeout'], 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 180;
  }

  /** Screensaver on/off switch. On unless explicitly set to false. */
  get screensaverEnabled(): boolean {
    return (this.params['ScreensaverEnabled'] ?? 'true').toLowerCase() !== 'false';
  }

  /** Media id of the screensaver video, or null for no screensaver. */
  get screensaverVideoId(): any {
    return this.screensaverVideo;
  }

  /** Media id of the screensaver-overlay template instance that dismisses the screensaver. */
  get screensaverOverlayId(): any {
    return this.screensaverOverlay;
  }

  /** Seconds of "screen resets in N" countdown after the idle timeout; 0 (the default) = none. */
  get idleCountdownSeconds(): number {
    const parsed = parseInt(this.params['IdleCountdownSeconds'], 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  // ── Dev defaults ──────────────────────────────────────────────────────────

  private devDefaults(): Record<string, any> {
    return {
      InventoryApiUrl: 'https://api.wayke.se/search',
      // Empty on purpose: an ID outranks branch names, so a non-empty default would silently
      // override every dealer's branch configuration with this one dealer's inventory.
      DealerId: '',
      LkbBranchName: 'Bildeve AB - Bergahuset',
      SearchableBranchNames: 'Bildeve AB - Bergahuset, Bildeve AB - Landskrona, Volvo Car Hisings Backa',
      InterestRate: '7.95',
      AllBrandsAvailable: 'false',
      WaykeApiToken: '68OaLKCeo4M6ZnHs8NPxZuvFuDdyA9EM',
      SessionIdleTimeout: '180',
      NameFilters: [
        "AHLBERG BIL|Ahlberg Bil | ",
        "BILBOLAGET|Bilbolaget | ",
        "BILDEVE|Bildeve AB - | ",
        "BILIA|Bilia| ",
        "BILKOMPANIET|Bilkompaniet i | ",
        "BILMÅNSSON|Bilmånsson | ",
        "BOGESUNDS|Bogesunds Bil | ",
        "BRANDT BIL|Brandt Bil - | ",
        "FINNVEDENS|Finnvedens Bil | ",
        "HELMIA|Helmia Bil AB | ",
        "LILJAS|Liljas Personbilar | ",
        "NYBERGS|Nybergs Bil | ",
        "REJMES|Rejmes Halland - | ",
        "ROLF|Rolf Ericson Bil | ",
        "SKOBES|Skobes Bil | ",
        "STENDAHLS|Stendahls Bil | ",
        "VOLVO CAR|Volvo Car | ",
        "TAGE REJMES BIL I|Tage Rejmes Bil i|"
      ]
    };
  }
}
