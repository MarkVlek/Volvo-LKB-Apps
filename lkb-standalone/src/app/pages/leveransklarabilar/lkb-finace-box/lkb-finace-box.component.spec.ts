import { fakeAsync, tick } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { delay } from 'rxjs/operators';
import { LkbFinaceBoxComponent } from './lkb-finace-box.component';
import { AnalyticsService } from '../../../services/analytics.service';
import { LkbService, WaykePayment } from '../../../services/lkb.service';
import { VolvoLeveransklarabilar } from '../models/LkbCategory';

describe('LkbFinaceBoxComponent', () => {

  const analyticsStub = { track: () => { } } as unknown as AnalyticsService;

  /** Wayke's real answer for V90 JHZ89J (309 900 kr) — the client's wayke.se screenshot. */
  const payment: WaykePayment = {
    interest: 0.0755,
    effectiveInterest: 0.0782,
    duration: { min: 12, max: 84, step: 12 },
    downPayment: { min: 61980, max: 247920, step: 15495 },
  };

  function lkbStub(result: any): LkbService {
    return {
      getWaykePayment: () => result,
      getInterestRate: () => 7.95,
    } as unknown as LkbService;
  }

  function makeCar(interestRate = '6.95'): VolvoLeveransklarabilar {
    return { price: 309900, interestRate, waykeCarId: 'car-1' } as VolvoLeveransklarabilar;
  }

  it('does not throw when the car input has not arrived yet', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(of(payment)));
    component.car = undefined;

    // The detail page renders this box before its vehicle fetch resolves. ngAfterViewInit waits
    // 100ms and then reads the car, so a slower-than-100ms API response used to throw
    // "Cannot read properties of undefined (reading 'interestRate')".
    component.ngOnInit();
    expect(() => { component.ngAfterViewInit(); tick(100); }).not.toThrow();
  }));

  it('uses the rate and slider bounds from the Wayke payment lookup', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(of(payment)));
    component.car = makeCar();

    component.ngOnInit();
    component.ngAfterViewInit();
    tick(100);

    expect(component.interestRate).toBe(7.55);
    expect(component.effectiveInterestRate).toBe(7.82);
    expect(component.downPaymentRange.max).toBe(247920);
    expect(component.startPrice).toBe(61980);   // 20% of 309 900
  }));

  it('matches wayke.se: 36 months, 170 445 down, 7.55% → 4 341 kr/mån', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(of(payment)));
    component.car = makeCar();
    component.ngOnInit();
    component.ngAfterViewInit();
    tick(100);

    component.installment$.next(36);
    component.startPrice$.next(170445);

    expect(component.currentCost).toBe(4341);
    tick(600);
  }));

  it('falls back to the inventory rate, with a computed effective rate, when Wayke fails', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(throwError(() => new Error('down'))));
    component.car = makeCar('7.3');

    component.ngOnInit();
    component.ngAfterViewInit();
    tick(100);

    expect(component.interestRate).toBe(7.3);
    expect(component.effectiveInterestRate).toBe(7.55);
    expect(component.currentCost).toBeGreaterThan(0);
  }));

  describe('with fees, where the effective rate depends on term and down payment', () => {

    /** Wayke's real answers for XC70 AWA593 at Bilbolaget Gävle (6.80%, 595 kr setup + 59 kr/mån). */
    function feeStub(delays: { [duration: number]: number } = {}) {
      const effectiveByDuration = { 84: 0.0849, 36: 0.0882, 12: 0.0958 };
      const calls: [string, number, number][] = [];
      const service = {
        getWaykePayment: (id: string, duration: number, downPayment: number) => {
          calls.push([id, duration, downPayment]);
          // Like Wayke: a zero loan (down payment = the 125 800 kr price) comes back as 0% / 0%.
          const zeroLoan = downPayment >= 125800;
          const answer = of({
            ...payment,
            interest: zeroLoan ? 0 : 0.068,
            effectiveInterest: zeroLoan ? 0 : effectiveByDuration[duration],
          });
          return delays[duration] ? answer.pipe(delay(delays[duration])) : answer;
        },
        getInterestRate: () => 7.95,
      } as unknown as LkbService;
      return { service, calls };
    }

    function open(service: LkbService): LkbFinaceBoxComponent {
      const component = new LkbFinaceBoxComponent(analyticsStub, service);
      component.car = { ...makeCar(), price: 125800 };
      component.ngOnInit();
      component.ngAfterViewInit();
      tick(100);
      return component;
    }

    it('asks Wayke again for the chosen term once the slider settles', fakeAsync(() => {
      const { service, calls } = feeStub();
      const component = open(service);
      expect(component.effectiveInterestRate).toBe(8.49);

      // A drag passes through several values; only the one it settles on is looked up.
      component.installment$.next(60);
      component.installment$.next(36);
      component.installment$.next(12);
      tick(600);

      expect(calls.length).toBe(2);   // the initial lookup + one refresh
      expect(calls[1]).toEqual(['car-1', 12, component.startPrice]);
      expect(component.interestRate).toBe(6.8);
      expect(component.effectiveInterestRate).toBe(9.58);
      component.ngOnDestroy();
    }));

    it('asks Wayke again when the down payment changes', fakeAsync(() => {
      const { service, calls } = feeStub();
      const component = open(service);

      component.startPrice$.next(62900);
      tick(600);

      expect(calls[1]).toEqual(['car-1', 84, 62900]);
      component.ngOnDestroy();
    }));

    it('shows the answer for the latest choice even if an older one arrives later', fakeAsync(() => {
      const { service } = feeStub({ 36: 2000 });
      const component = open(service);

      component.installment$.next(36);   // slow answer
      tick(600);
      component.installment$.next(12);   // fast answer
      tick(600);
      tick(2000);

      expect(component.effectiveInterestRate).toBe(9.58);
      component.ngOnDestroy();
    }));

    it('keeps the last known rate when the refresh fails', fakeAsync(() => {
      let fail = false;
      const { service: working } = feeStub();
      const service = {
        getWaykePayment: (id: string, duration: number, downPayment: number) => fail
          ? throwError(() => new Error('down'))
          : working.getWaykePayment(id, duration, downPayment),
        getInterestRate: () => 7.95,
      } as unknown as LkbService;
      const component = open(service);

      fail = true;
      component.installment$.next(12);
      tick(600);
      expect(component.effectiveInterestRate).toBe(8.49);

      // and a later change still gets looked up — one failure does not end the refreshing
      fail = false;
      component.installment$.next(36);
      tick(600);
      expect(component.effectiveInterestRate).toBe(8.82);
      component.ngOnDestroy();
    }));

    it('does not ask for a rate when the down payment covers the whole price', fakeAsync(() => {
      const { service, calls } = feeStub();
      const component = open(service);

      component.startPrice$.next(125800);
      tick(600);

      expect(calls.length).toBe(1);
      expect(component.interestRate).toBe(6.8);
      expect(component.effectiveInterestRate).toBe(8.49);
      expect(component.currentCost).toBe(0);
      component.ngOnDestroy();
    }));

    it('applies only the newest answer when a slider moves before the first answer arrives', fakeAsync(() => {
      const { service } = feeStub({ 84: 2000 });   // the first lookup (84 months) is slow
      const component = new LkbFinaceBoxComponent(analyticsStub, service);
      component.car = { ...makeCar(), price: 125800 };
      component.ngOnInit();
      component.ngAfterViewInit();
      tick(100);                 // first lookup sent

      component.installment$.next(12);
      tick(600);                 // refresh sent and answered
      tick(2000);                // when the first answer would have landed

      expect(component.effectiveInterestRate).toBe(9.58);
      expect(component.downPaymentRange).not.toBeNull();
      component.ngOnDestroy();
    }));

    it("switches from the fallback rate to Wayke's, bounds included, once Wayke answers", fakeAsync(() => {
      let fail = true;
      const { service: working } = feeStub();
      const service = {
        getWaykePayment: (id: string, duration: number, downPayment: number) => fail
          ? throwError(() => new Error('down'))
          : working.getWaykePayment(id, duration, downPayment),
        getInterestRate: () => 7.95,
      } as unknown as LkbService;
      const component = open(service);
      expect(component.interestRate).toBe(6.95);   // the inventory record's rate
      expect(component.downPaymentRange).toBeNull();

      fail = false;
      component.installment$.next(12);
      tick(600);

      expect(component.interestRate).toBe(6.8);
      expect(component.effectiveInterestRate).toBe(9.58);
      expect(component.downPaymentRange).not.toBeNull();
      component.ngOnDestroy();
    }));
  });

  it('keeps the down payment inside the bounds Wayke answers with', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(of(payment).pipe(delay(1000))));
    component.car = makeCar();
    component.ngOnInit();
    component.ngAfterViewInit();
    tick(100);

    component.startPrice$.next(300000);   // above Wayke's maximum, before Wayke has answered
    tick(600);
    tick(1000);

    expect(component.startPrice).toBe(247920);
    component.ngOnDestroy();
  }));

  it('splits the loan evenly over the term at a 0% campaign rate', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(of({ ...payment, interest: 0, effectiveInterest: 0 })));
    component.car = makeCar();
    component.ngOnInit();
    component.ngAfterViewInit();
    tick(100);

    // 309 900 − 61 980 down = 247 920 kr over 84 months
    expect(component.currentCost).toBe(2951);
  }));

  it('falls back to the Harmony rate when the vehicle has no rate either', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(throwError(() => new Error('down'))));
    component.car = { ...makeCar(), interestRate: undefined };

    component.ngOnInit();
    component.ngAfterViewInit();
    tick(100);

    expect(component.interestRate).toBe(7.95);
  }));
});
