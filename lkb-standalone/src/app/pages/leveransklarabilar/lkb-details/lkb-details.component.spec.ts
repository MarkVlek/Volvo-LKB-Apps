import { ElementRef } from '@angular/core';
import { MatDrawer } from '@angular/material/sidenav';
import { NEVER, Subject } from 'rxjs';
import { LkbDetailsComponent } from './lkb-details.component';
import { LkbInsuranceComponent } from '../lkb-insurance/lkb-insurance.component';
import { LkbService } from '../../../services/lkb.service';
import { HarmonyConfigService } from '../../../services/harmony-config.service';
import { AnalyticsService } from '../../../services/analytics.service';

describe('LkbDetailsComponent — insurance drawer', () => {

  const analyticsStub = { track: () => { } } as unknown as AnalyticsService;

  function openPage() {
    const lkbService = {
      getCar: () => NEVER,
      selectedCar: { id: 'car-1' },
      toggleDrawer$: new Subject<void>(),
      showInsurance: false,
    } as unknown as LkbService;
    const page = new LkbDetailsComponent(lkbService, { dealerId: 'dealer-1' } as HarmonyConfigService, analyticsStub);
    const closedStart = new Subject<void>();
    // Like MatDrawer, `opened` turns false the moment a close starts, before the animation ends.
    const drawer = {
      opened: true,
      closedStart,
      toggle() { this.opened = !this.opened; },
      open() { this.opened = true; },
      close() { this.opened = false; },
    };
    page.drawer = drawer as unknown as MatDrawer;
    page.insurance = new LkbInsuranceComponent(lkbService, analyticsStub);
    page.ngOnInit();
    page.ngAfterViewInit();
    return { page, lkbService, closedStart, drawer };
  }

  // Closing by a tap beside the drawer used to leave the personnummer in the field for whoever
  // opened the drawer next. The X button, a tap beside it and Esc all start the same close.
  it('empties the personnummer field however the drawer is closed', () => {
    const { page, closedStart } = openPage();
    page.insurance.searchValue = '811218-9876';
    page.insurance.input = { nativeElement: { value: '811218-9876' } } as ElementRef;

    closedStart.next();

    expect(page.insurance.searchValue).toBe('');
    expect(page.insurance.input.nativeElement.value).toBe('');
  });

  it('stops answering the close button once the page is gone', () => {
    const { page, lkbService, drawer } = openPage();

    page.ngOnDestroy();
    lkbService.toggleDrawer$.next();   // the X in the next car page's drawer

    expect(drawer.opened).toBeTrue();  // this old page's drawer is left alone
  });

  // The X used to toggle the drawer. A second tap during the ~400 ms close animation, when the
  // drawer already counts as closed, opened it again.
  it('stays closed when the X is tapped twice', () => {
    const { lkbService, drawer } = openPage();

    lkbService.toggleDrawer$.next();
    lkbService.toggleDrawer$.next();

    expect(drawer.opened).toBeFalse();
  });
});
