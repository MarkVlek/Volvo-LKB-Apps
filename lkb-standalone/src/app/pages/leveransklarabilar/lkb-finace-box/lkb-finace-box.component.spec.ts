import { fakeAsync, tick } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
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
    expect(() => { component.ngAfterViewInit(); tick(100); }).not.toThrow();
  }));

  it('uses the rate and slider bounds from the Wayke payment lookup', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(of(payment)));
    component.car = makeCar();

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

    component.ngAfterViewInit();
    tick(100);

    expect(component.interestRate).toBe(7.3);
    expect(component.effectiveInterestRate).toBe(7.55);
    expect(component.currentCost).toBeGreaterThan(0);
  }));

  it('falls back to the Harmony rate when the vehicle has no rate either', fakeAsync(() => {
    const component = new LkbFinaceBoxComponent(analyticsStub, lkbStub(throwError(() => new Error('down'))));
    component.car = { ...makeCar(), interestRate: undefined };

    component.ngAfterViewInit();
    tick(100);

    expect(component.interestRate).toBe(7.95);
  }));
});
