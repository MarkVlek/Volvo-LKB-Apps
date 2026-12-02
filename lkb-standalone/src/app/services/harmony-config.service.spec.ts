import { HarmonyConfigService } from './harmony-config.service';
import mframe from '../../mframe.json';

/**
 * Covers where the configuration comes from. The dev defaults name a real dealer, so it matters
 * that they are reachable only when no player is present at all.
 */
describe('HarmonyConfigService — configuration source', () => {

  afterEach(() => delete (window as any).Loader);

  it('uses the dev defaults when there is no player', () => {
    delete (window as any).Loader;

    expect(new HarmonyConfigService().searchableBranchNames).toContain('Bildeve');
  });

  it('shows no inventory rather than the sample dealer when the player Loader fails', () => {
    (window as any).Loader = {
      getComponents: () => { throw new Error('Loader unavailable'); }
    };

    const service = new HarmonyConfigService();

    expect(service.dealerId).toBe('');
    expect(service.searchableBranchNames).toBe('');
  });
});

describe('HarmonyConfigService — idle timeout', () => {

  afterEach(() => delete (window as any).Loader);

  it('reads Session Idle Timeout from Screensaver Settings in the shipped mframe', async () => {
    const components = JSON.parse(JSON.stringify((mframe as any).components));
    const section = components.find((c: any) => c.name === 'Screensaver Settings');
    section.params.find((p: any) => p.name === 'SessionIdleTimeout').value = '45';
    (window as any).Loader = { getComponents: () => Promise.resolve(components), ready: () => { } };

    const service = new HarmonyConfigService();
    await service.loaded;

    expect(service.sessionIdleTimeoutSeconds).toBe(45);
    expect(components.some((c: any) => c.name === 'Analytics Settings')).toBeFalse();
  });
});

describe('HarmonyConfigService — screensaver switch', () => {

  afterEach(() => delete (window as any).Loader);

  function withSwitch(value: string | undefined): boolean {
    delete (window as any).Loader;
    const service = new HarmonyConfigService();
    if (value === undefined) delete (service as any).params['ScreensaverEnabled'];
    else (service as any).params['ScreensaverEnabled'] = value;
    return service.screensaverEnabled;
  }

  it('is on by default, including for an mframe saved before the switch existed', () => {
    expect(withSwitch(undefined)).toBeTrue();
  });

  it('follows the Harmony bool', () => {
    expect(withSwitch('true')).toBeTrue();
    expect(withSwitch('false')).toBeFalse();
  });
});
