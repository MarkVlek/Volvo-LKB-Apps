import { AfterViewInit, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { merge, of, Subject, Subscription } from 'rxjs';
import { catchError, debounceTime, filter, switchMap } from 'rxjs/operators';
import { describeCar, VolvoLeveransklarabilar } from '../models/LkbCategory';
import { AnalyticsService } from '../../../services/analytics.service';
import { LkbService, WaykePayment, WaykeRange } from '../../../services/lkb.service';

@Component({
  selector: 'app-lkb-finace-box',
  templateUrl: './lkb-finace-box.component.html',
  styleUrls: ['./lkb-finace-box.component.scss']
})
export class LkbFinaceBoxComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() car: VolvoLeveransklarabilar;

  private subscriptions = new Subscription();

  constructor(private analytics: AnalyticsService, private lkbService: LkbService) { }

  /** Nominal and effective annual rate in percent, e.g. 7.55. Unset until the rate has loaded. */
  interestRate: number;
  effectiveInterestRate: number;
  /** Slider bounds from Wayke; null means the local defaults in the template apply. */
  downPaymentRange: WaykeRange = null;
  durationRange: WaykeRange = null;
  currentCost: number;

  installment: number = 84;
  installment$: Subject<number> = new Subject<number>();

  startPrice: number;
  startPrice$: Subject<number> = new Subject<number>();

  /** Asks Wayke for the rate at the current slider values. */
  private lookup$ = new Subject<void>();

  ngOnInit(): void {
    this.installment$.subscribe(value => {
      this.installment = value;
      this.currentCost = this.calculateMonthlyPayment();
    });
    this.startPrice$.subscribe(value => {
      this.startPrice = value;
      this.currentCost = this.calculateMonthlyPayment();
    })

    // Separate debounced subscriptions so a slider drag reports once, on the value it settles on,
    // while the displayed cost above keeps updating live from the subscriptions in place already.
    this.subscriptions.add(this.startPrice$.pipe(debounceTime(600)).subscribe(() => {
      this.analytics.track(true, 'Finance',
        `User adjusted down payment to ${this.formatNumber(this.startPrice)} — ${this.formatNumber(this.currentCost)}/month for ${describeCar(this.car)}`);
    }));
    this.subscriptions.add(this.installment$.pipe(debounceTime(600)).subscribe(() => {
      this.analytics.track(true, 'Finance',
        `User adjusted period to ${this.installment} months — ${this.formatNumber(this.currentCost)}/month for ${describeCar(this.car)}`);
    }));

    // Where the lender charges fees (e.g. Volvofinans at Bilbolaget: 595 kr setup + 59 kr/mån) the
    // effective rate depends on the term and the down payment, so ask Wayke again once a slider
    // settles.
    this.subscriptions.add(merge(this.startPrice$, this.installment$).pipe(debounceTime(600))
      .subscribe(() => this.lookup$.next()));

    // The first lookup and every refresh share one switchMap, so only the answer to the newest
    // request is applied — a slow first answer cannot overwrite a newer one. A failure keeps the
    // rate already shown and does not stop later lookups.
    this.subscriptions.add(this.lookup$.pipe(
      // With no loan (down payment = full price) Wayke answers 0% / 0%: not a rate to show.
      filter(() => !!this.car && this.startPrice < this.car.price),
      switchMap(() => this.lkbService.getWaykePayment(this.car.waykeCarId, this.installment, this.startPrice)
        .pipe(catchError(() => of(null))))
    ).subscribe(payment => payment ? this.applyPayment(payment) : this.applyFallback()));
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      // The detail page fetches its vehicle asynchronously, so this can fire before the car input
      // is populated. The template already guards (*ngIf and car?.), so match that here.
      if (!this.car) return;

      this.startPrice = Math.round(this.car.price * 0.2);
      this.lookup$.next();
    }, 100)
  }

  private applyPayment(payment: WaykePayment) {
    // The first answer that arrives brings Wayke's slider bounds; keep both sliders inside them.
    if (!this.downPaymentRange) {
      this.downPaymentRange = payment.downPayment;
      this.durationRange = payment.duration;
      this.startPrice = Math.min(Math.max(this.startPrice, payment.downPayment.min), payment.downPayment.max);
      this.installment = Math.min(this.installment, payment.duration.max);
    }
    this.setRate(payment.interest * 100, payment.effectiveInterest * 100);
  }

  /**
   * Wayke unreachable before any rate is shown: the inventory record's rate, else the Harmony
   * fallback setting. With no fees, the effective rate is the nominal rate compounded monthly.
   */
  private applyFallback() {
    if (this.interestRate != null) return;
    const rate = parseFloat(this.car.interestRate) || this.lkbService.getInterestRate();
    this.setRate(rate, (Math.pow(1 + rate / 1200, 12) - 1) * 100);
  }

  private setRate(interest: number, effectiveInterest: number) {
    this.interestRate = Math.round(interest * 100) / 100;
    this.effectiveInterestRate = Math.round(effectiveInterest * 100) / 100;
    this.currentCost = this.calculateMonthlyPayment();
  }

  startChashChange(event: Event) {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    this.startPrice$.next(value);
  }

  installmentChange(event: Event) {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    this.installment$.next(value);
  }

  calculateMonthlyPayment(): number {
    var p = this.car.price - this.startPrice;
    var annInt = this.interestRate;
    var monInt = annInt / 1200;
    var n = this.installment;
    var i = Math.pow((1 + monInt), n);
    // A 0% campaign rate would turn the annuity formula into 0/0.
    var payment = monInt ? (p * monInt * i) / (i - 1) || 0 : p / n;
    return Math.round(payment);
  }

  formatNumber(num: number) {
    return new Intl.NumberFormat('fr-FR', { useGrouping: true }).format(num);
  }
}
