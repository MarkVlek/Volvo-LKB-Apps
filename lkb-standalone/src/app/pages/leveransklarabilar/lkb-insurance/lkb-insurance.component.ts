import { ChangeDetectorRef, Component, ElementRef, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { LkbService } from '../../../services/lkb.service';
import { AnalyticsService } from '../../../services/analytics.service';
import { Addons, LkbInsurance } from '../models/LkbInsurance';
import { describeCar } from '../models/LkbCategory';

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

  constructor(public lkbService: LkbService, private analytics: AnalyticsService) { }

  ngOnInit(): void {
    this.lkbService.toggleDrawer$.subscribe(() => {
      this.lkbService.showInsurance = false;
      this.searchValue = ""
      this.input.nativeElement.value = "";
      this.error = false;
    })
    this.onInsurance = false;

    this.subscriptions.add(this.milesChange$.pipe(debounceTime(600)).subscribe(miles => {
      this.analytics.track(true, 'Insurance', `User set driving distance to ${miles} mil`);
    }));
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  onClose() {
    this.lkbService.toggleDrawer$.next();
    this.searchValue = ""
    this.input.nativeElement.value = "";
    this.error = false;
  }

  onSearch() {
    this.showSpinner = true;
    this.error = false;
    // The request itself is the signal. The personnummer in searchValue is deliberately absent.
    this.analytics.track(true, 'Insurance',
      `User requested an insurance quote for ${describeCar(this.lkbService.selectedCar)}`);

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

    if (
      this.carBrand.toUpperCase().includes("VOLVO") ||
      this.carBrand.toUpperCase().includes("RENAULT") ||
      this.carBrand.toUpperCase().includes("DACIA")) {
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

    this.lkbService.getWaykeInsurance(waykeBody).subscribe({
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
    if (value == "back" && this.searchValue != "") {
      this.searchValue = this.searchValue.slice(0, -1);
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
