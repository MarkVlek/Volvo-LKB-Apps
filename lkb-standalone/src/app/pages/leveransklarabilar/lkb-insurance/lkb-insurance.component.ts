import { ChangeDetectorRef, Component, ElementRef, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { LkbService } from '../../../services/lkb.service';
import { AnalyticsService } from '../../../services/analytics.service';
import { Addons, LkbInsurance } from '../models/LkbInsurance';
import { describeCar } from '../models/LkbCategory';

/**
 * Whether the numpad's ÅÅMMDD-XXXX or ÅÅÅÅMMDD-XXXX can be a personnummer: a month that exists, a
 * day that exists (+ 60 in a samordningsnummer) and a correct check digit. A failed attempt can make
 * Wayke refuse the next ones for a while, so a mistyped number is caught before it is sent.
 */
function isPersonnummer(value: string): boolean {
  const match = /^(?:19|20)?(\d{6})-(\d{4})$/.exec(value);
  if (!match) return false;
  const digits = match[1] + match[2];
  const month = +digits.slice(2, 4);
  const day = +digits.slice(4, 6) % 60;
  // Luhn: double every other digit from the first, add up the digits of the results.
  const sum = digits.split('').reduce((total, digit, i) => {
    const n = +digit * (i % 2 ? 1 : 2);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 && sum % 10 === 0;
}

@Component({
  selector: 'app-lkb-insurance',
  templateUrl: './lkb-insurance.component.html',
  styleUrls: ['./lkb-insurance.component.scss']
})
export class LkbInsuranceComponent implements OnInit, OnDestroy {
  @Input() carBrand: string;
  @Input() regNr: string;
  @Input() dealerId: string;
  @Input() waykeBranchId: string;
  @Input() waykeCarId: string;
  onInsurance: boolean;
  miles: number = 500;
  error: boolean = false;

  insuranceError: boolean = false;
  /** The typed number cannot be a personnummer, so it was not sent. */
  invalidNumber: boolean = false;
  showSpinner: boolean = false;
  insurances: LkbInsurance[] = [];
  chosenAddons: any[] = [];

  @ViewChild('input', { static: false }) input: ElementRef;
  form: FormGroup;
  // NOTE: searchValue holds a personnummer. It must never reach an analytics event, nor must
  // anything derived from it (length, prefix, validity). See the analytics design spec.
  searchValue: string = "";
  searchValue$: Subject<string> = new Subject<string>();

  private milesChange$: Subject<number> = new Subject<number>();
  private subscriptions = new Subscription();
  /** The quote request on its way, if any. */
  private request: Subscription;

  constructor(public lkbService: LkbService, private analytics: AnalyticsService) { }

  ngOnInit(): void {
    // The flag lives on the app-wide service, so it outlives a car page that the idle reset closed
    // with a quote on screen. A new form always starts on the form, not on that empty result panel.
    this.lkbService.showInsurance = false;
    this.onInsurance = false;

    this.subscriptions.add(this.milesChange$.pipe(debounceTime(600)).subscribe(miles => {
      this.analytics.track(true, 'Insurance', `User set driving distance to ${miles} mil`);
    }));
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    // The drawer's close (and so reset()) does not run when the whole page goes; an answer still on
    // its way would otherwise open the result panel for the next car page.
    this.request?.unsubscribe();
  }

  onClose() {
    // The drawer's closing calls reset(), whichever way the visitor closed it.
    this.lkbService.toggleDrawer$.next();
  }

  /**
   * Back to an empty form for the next visitor: no personnummer, no warning, no quote. A request
   * still on its way is dropped, so its answer cannot open the result panel for someone else.
   */
  reset() {
    this.request?.unsubscribe();
    this.showSpinner = false;
    this.lkbService.showInsurance = false;
    this.searchValue = "";
    if (this.input) this.input.nativeElement.value = "";
    this.error = false;
    this.invalidNumber = false;
  }

  onSearch() {
    // A second tap while the request is on its way would count as a second attempt at Wayke; one
    // while the warning about this unchanged number is showing adds nothing. Ignoring both alike
    // also keeps a double tap from telling analytics whether the number was valid.
    if (this.showSpinner || this.invalidNumber) return;
    // The request itself is the signal. The personnummer in searchValue is deliberately absent.
    this.analytics.track(true, 'Insurance',
      `User requested an insurance quote for ${describeCar(this.lkbService.selectedCar)}`);
    this.error = false;

    this.invalidNumber = !isPersonnummer(this.searchValue);
    if (this.invalidNumber) {
      // Reported like any failed quote: analytics must not learn whether the number was valid.
      this.analytics.track(false, 'Insurance', 'Insurance quote failed');
      return;
    }

    this.showSpinner = true;

    let drivingDistance = 1;
    const miles = this.miles;
    if (miles > 0 && miles <= 1000) {
      drivingDistance = 1;
    } else if (miles <= 1500) {
      drivingDistance = 2;
    } else if (miles <= 2000) {
      drivingDistance = 3;
    } else if (miles <= 2500) {
      drivingDistance = 4;
    } else {
      drivingDistance = 5;
    }

    let dealerType = "IMF"; // contains “VRF” if brand is Volvo,Renault or Dacia, else it should contain “IMF”

    const brand = (this.carBrand ?? "").toUpperCase();   // a car without a manufacturer must not throw here
    if (
      brand.includes("VOLVO") ||
      brand.includes("RENAULT") ||
      brand.includes("DACIA")) {
      dealerType = "VRF";
    }

    let body = {
      "CarRegistrationNumber": this.regNr,
      "SocialSecurityNumber": this.searchValue,
      "DrivingDistanceClass": drivingDistance,
      "DealerId": this.dealerId,
      "DealerType": dealerType,
      "CarBrand": this.carBrand,
      "ReturnInsuranceItems": true,
      "ReturnInsuranceDescription": true,
      "AddOns": [
        "p_trygg",
        "p_caren",
        "p_premie_sjrel"
      ]
    }

    let waykeBody = {
      "branchId": this.waykeBranchId,
      "drivingDistance": drivingDistance,
      "socialId": this.searchValue,
      "vehicleId": this.waykeCarId
    }

    this.request = this.lkbService.getWaykeInsurance(waykeBody).subscribe({
      next: (data) => {
        // A 200 can still carry no insurances (e.g. an unknown personnummer). Treat a missing,
        // empty or unreadable answer as a failure rather than opening an empty result panel.
        let insurances: LkbInsurance[] = [];
        try {
          insurances = JSON.parse(data)?.response?.insurances ?? [];
        } catch { }
        this.analytics.track(false, 'Insurance',
          `Insurance quote returned ${insurances.length} options`);
        if (insurances.length) {
          this.insurances = insurances;
          this.insuranceError = false;
          this.lkbService.showInsurance = true;
        } else {
          this.showFailure();
        }
        this.showSpinner = false;
      },
      error: () => {
        this.analytics.track(false, 'Insurance', 'Insurance quote failed');
        this.showFailure();
        this.showSpinner = false;
      }
    });
  }

  /** Keeps the form open with an error line under the button until the next attempt or close. */
  private showFailure() {
    this.insuranceError = true;
    this.lkbService.showInsurance = false;
    this.error = true;
  }

  changeMiles(event: number) {
    this.miles = event;
    this.milesChange$.next(event);
  }

  checkMiles(miles: number) {
    if (miles > 2500) {
      return `${2500}+`
    }
    else return miles;
  }

  chooseAddon(addon: Addons, insurance: LkbInsurance) {
    if (!this.chosenAddons.includes(addon)) {
      this.analytics.track(true, 'Insurance',
        `User selected add-on ${addon.name} (+${addon.monthlyPrice}/month)`);
      this.chosenAddons.push(addon)
      insurance.price = insurance.price += addon.monthlyPrice;
    }
    else {
      var addonToRemove = this.chosenAddons.indexOf(addon);
      this.chosenAddons.splice(addonToRemove, 1)
      insurance.price = insurance.price -= addon.monthlyPrice;
    }
  }

  onKeyClick(value: any) {
    this.invalidNumber = false;   // the visitor is correcting the number
    if (value == "back" && this.searchValue != "") {
      // The dash goes together with the digit before it, so it comes back in place as typing goes
      // on. Removing only the dash let the next digits run on without one.
      this.searchValue = this.searchValue.slice(0, this.searchValue.endsWith("-") ? -2 : -1);
    }
    else if (value != "back") {

      let twelveFigureSocialSecurity = this.searchValue.startsWith("19") || this.searchValue.startsWith("20")

      if (this.searchValue.length == 13 && twelveFigureSocialSecurity) {
        value = ""
      }
      else if (this.searchValue.length == 11 && !twelveFigureSocialSecurity) {
        value = ""
      }

      this.searchValue += value;

      if (this.searchValue.length == 6 && !twelveFigureSocialSecurity) {
        this.searchValue += "-"
      }
      else if (this.searchValue.length == 8 && twelveFigureSocialSecurity) {
        this.searchValue += "-"
      }

    }

    this.input.nativeElement.value = this.searchValue;
    this.searchValue$.next(this.searchValue);
  }
}
