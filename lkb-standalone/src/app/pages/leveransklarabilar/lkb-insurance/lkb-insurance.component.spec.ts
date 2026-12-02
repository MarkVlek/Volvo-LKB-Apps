import { ElementRef, NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { LkbInsuranceComponent } from './lkb-insurance.component';
import { LkbService } from '../../../services/lkb.service';
import { AnalyticsService } from '../../../services/analytics.service';

const analyticsStub = { track: () => { } } as unknown as AnalyticsService;

/** Textbook personnummer (Skatteverket's example person), not a real visitor's. */
const VALID = '811218-9876';

const QUOTE = JSON.stringify({ successful: true, response: { insurances: [{ name: 'Helförsäkring', price: 512 }] } });

/** An LkbService stand-in that records every insurance request and answers with `answer`. */
function serviceStub(answer: Observable<string> = new Subject<string>()) {
  const requests: any[] = [];
  const lkbService = {
    getWaykeInsurance: (body: any) => { requests.push(body); return answer; },
    selectedCar: { manufacturer: 'Volvo', title: 'Volvo XC60' },
    showInsurance: false,
    toggleDrawer$: new Subject<void>(),
  } as unknown as LkbService;
  return { lkbService, requests };
}

/** The insurance form as a visitor finds it, with `number` typed on the numpad. */
function openForm(lkbService: LkbService, number = VALID): LkbInsuranceComponent {
  const component = new LkbInsuranceComponent(lkbService, analyticsStub);
  component.carBrand = 'Volvo';
  component.ngOnInit();
  component.searchValue = number;
  component.input = { nativeElement: { value: number } } as ElementRef;
  return component;
}

describe('LkbInsuranceComponent — quote result', () => {

  function search(answer: any) {
    const { lkbService } = serviceStub(answer);
    const component = openForm(lkbService);
    component.onSearch();
    return { component, lkbService };
  }

  function expectFailureShown({ component, lkbService }: ReturnType<typeof search>) {
    expect(component.error).toBeTrue();
    expect(component.showSpinner).toBeFalse();
    expect(lkbService.showInsurance).toBeFalse();
  }

  it('opens the result panel when insurances come back', () => {
    const { component, lkbService } = search(of(QUOTE));
    expect(lkbService.showInsurance).toBeTrue();
    expect(component.insurances.length).toBe(1);
    expect(component.error).toBeFalse();
    expect(component.showSpinner).toBeFalse();
  });

  // Before: an empty list opened a blank result panel, and a missing `response` threw inside the
  // subscriber so the spinner never stopped. Both looked like a frozen screen.
  it('shows the error line when the answer has no insurances', () => {
    expectFailureShown(search(of(JSON.stringify({ successful: true, response: { insurances: [] } }))));
  });

  it('shows the error line when the answer has no response at all', () => {
    expectFailureShown(search(of(JSON.stringify({ successful: false, response: null }))));
  });

  it('shows the error line when the answer is not JSON', () => {
    expectFailureShown(search(of('<html>oops</html>')));
  });

  it('shows the error line when the request fails', () => {
    expectFailureShown(search(throwError(() => new Error('404'))));
  });

  it('clears the error line when the visitor tries again', () => {
    const { lkbService } = serviceStub(throwError(() => new Error('404')));
    const component = openForm(lkbService);
    component.onSearch();
    expect(component.error).toBeTrue();

    (lkbService as any).getWaykeInsurance = () => of(JSON.stringify(
      { response: { insurances: [{ name: 'Halvförsäkring', price: 300 }] } }));
    component.onSearch();
    expect(component.error).toBeFalse();
  });

  // The Volvia request body that is built but never sent reads carBrand; a car without a
  // manufacturer used to throw there, after the spinner had started, so it never stopped.
  it('still asks for a quote when the car has no manufacturer', () => {
    const { lkbService, requests } = serviceStub(of(QUOTE));
    const component = openForm(lkbService);
    component.carBrand = undefined;

    component.onSearch();

    expect(requests.length).toBe(1);
    expect(component.showSpinner).toBeFalse();
  });
});

describe('LkbInsuranceComponent — what is sent to Wayke', () => {

  // A failed attempt can make Wayke refuse the next ones for a while, so a number that cannot be
  // right is caught here instead of being spent on a request.
  [
    { number: '', why: 'nothing typed' },
    { number: '811218-98', why: 'not finished' },
    { number: '811218-9875', why: 'wrong check digit' },
    { number: '811318-9875', why: 'month 13' },
    { number: '811232-9878', why: 'day 32' },
    { number: '19811218-9875', why: 'wrong check digit, 12-digit form' },
  ].forEach(({ number, why }) => {
    it(`does not send a number that cannot be a personnummer (${why})`, () => {
      const { lkbService, requests } = serviceStub();
      const component = openForm(lkbService, number);

      component.onSearch();

      expect(requests.length).toBe(0);
      expect(component.invalidNumber).toBeTrue();
      expect(component.showSpinner).toBeFalse();
    });
  });

  [
    { number: VALID, why: '10-digit form' },
    { number: '19811218-9876', why: '12-digit form' },
    { number: '701063-2391', why: 'samordningsnummer, day + 60' },
  ].forEach(({ number, why }) => {
    it(`sends a valid personnummer as typed (${why})`, () => {
      const { lkbService, requests } = serviceStub();
      const component = openForm(lkbService, number);

      component.onSearch();

      expect(requests.length).toBe(1);
      expect(requests[0].socialId).toBe(number);
      expect(component.invalidNumber).toBeFalse();
    });
  });

  it('drops the number warning as soon as the visitor corrects the number', () => {
    const { lkbService, requests } = serviceStub();
    const component = openForm(lkbService, '811218-9875');
    component.onSearch();
    expect(component.invalidNumber).toBeTrue();

    component.onKeyClick('back');
    expect(component.invalidNumber).toBeFalse();
    component.onKeyClick('6');
    component.onSearch();

    expect(requests.length).toBe(1);
    expect(requests[0].socialId).toBe(VALID);
  });

  // Hard rule (analytics design spec): nothing derived from the personnummer, validity included,
  // may reach analytics. Wayke answers a personnummer it cannot use with HTTP 500 (seen 2026-11-15),
  // logged as a failed quote. A number stopped here must read the same, for one tap or a double tap.
  [1, 2].forEach(taps => {
    it(`reports a number stopped here like one Wayke turned down (${taps} tap${taps > 1 ? 's' : ''})`, () => {
      function eventsFor(number: string) {
        const events: string[] = [];
        const analytics = { track: (_: boolean, category: string, details: string) => events.push(`${category}: ${details}`) };
        const answer = new Subject<string>();
        const { lkbService } = serviceStub(answer);
        const component = new LkbInsuranceComponent(lkbService, analytics as unknown as AnalyticsService);
        component.carBrand = 'Volvo';
        component.searchValue = number;
        for (let i = 0; i < taps; i++) component.onSearch();
        answer.error(new Error('500'));   // Wayke's answer comes after the taps
        return events;
      }

      expect(eventsFor('811218-9875')).toEqual(eventsFor(VALID));
    });
  });

  it('shows only the number warning when a retry after a failed quote has a mistyped number', () => {
    const { lkbService } = serviceStub(throwError(() => new Error('500')));
    const component = openForm(lkbService);
    component.onSearch();
    expect(component.error).toBeTrue();

    component.onKeyClick('back');
    component.onKeyClick('5');        // 811218-9875: wrong check digit
    component.onSearch();

    expect(component.invalidNumber).toBeTrue();
    expect(component.error).toBeFalse();
  });

  it('sends one request for a double tap', () => {
    const { lkbService, requests } = serviceStub();   // the answer is still on its way
    const component = openForm(lkbService);

    component.onSearch();
    component.onSearch();

    expect(requests.length).toBe(1);
  });
});

describe('LkbInsuranceComponent — a clean form for the next visitor', () => {

  // The quote panel flag lives on the app-wide LkbService. When the idle reset left a car page with
  // a quote on screen, the next visitor's drawer opened on an empty result panel.
  it('starts on the form even if the last visitor left a quote on screen', () => {
    const { lkbService } = serviceStub();
    lkbService.showInsurance = true;

    openForm(lkbService);

    expect(lkbService.showInsurance).toBeFalse();
  });

  it('forgets the number, the warnings and the quote when reset', () => {
    const { lkbService } = serviceStub();
    const component = openForm(lkbService);
    component.error = true;
    component.invalidNumber = true;
    lkbService.showInsurance = true;

    component.reset();

    expect(component.searchValue).toBe('');
    expect(component.input.nativeElement.value).toBe('');
    expect(component.error).toBeFalse();
    expect(component.invalidNumber).toBeFalse();
    expect(lkbService.showInsurance).toBeFalse();
  });

  // The page can go (Tillbaka, the idle reset) while a quote is on its way. The drawer's close does
  // not run then, so the answer used to land after the next car page's form had started, and that
  // visitor's drawer opened on an empty result panel.
  it('drops a request still on its way when the form goes away', () => {
    const answer = new Subject<string>();
    const { lkbService } = serviceStub(answer);
    const component = openForm(lkbService);
    component.onSearch();

    component.ngOnDestroy();
    openForm(lkbService);             // the next car page's form
    answer.next(QUOTE);

    expect(lkbService.showInsurance).toBeFalse();
  });

  it('resets from the quote panel, where the number field is not on screen', () => {
    const { lkbService } = serviceStub(of(QUOTE));
    const component = openForm(lkbService);
    component.onSearch();
    component.input = undefined;     // the quote replaced the form, field included

    expect(() => component.reset()).not.toThrow();
    expect(component.searchValue).toBe('');
    expect(lkbService.showInsurance).toBeFalse();
  });

  it('does not show a quote that arrives after the reset, and can ask again at once', () => {
    const answer = new Subject<string>();
    const { lkbService, requests } = serviceStub(answer);
    const component = openForm(lkbService);
    component.onSearch();

    component.reset();               // the visitor closed the drawer while waiting
    answer.next(QUOTE);

    expect(lkbService.showInsurance).toBeFalse();
    expect(component.showSpinner).toBeFalse();

    component.searchValue = VALID;   // the next visitor
    component.onSearch();
    expect(requests.length).toBe(2);
  });
});

describe('LkbInsuranceComponent — the numpad', () => {

  // The dash is added after the 6th digit (8th in the 12-digit form). A backspace right after it
  // used to remove only the dash, and the digits typed next ran on without one: a number the check
  // then refused although the visitor had typed it right.
  [
    { keys: '811218<89876', shown: VALID },
    { keys: '19811218<89876', shown: '19811218-9876' },
  ].forEach(({ keys, shown }) => {
    it(`keeps the dash in place after a backspace over it (${shown})`, () => {
      const { lkbService, requests } = serviceStub();
      const component = openForm(lkbService, '');

      keys.split('').forEach(key => component.onKeyClick(key === '<' ? 'back' : key));
      component.onSearch();

      expect(component.searchValue).toBe(shown);
      expect(component.input.nativeElement.value).toBe(shown);
      expect(requests.length).toBe(1);
    });
  });
});

describe('LkbInsuranceComponent — on screen', () => {

  function render() {
    const { lkbService } = serviceStub();
    TestBed.configureTestingModule({
      declarations: [LkbInsuranceComponent],
      providers: [
        { provide: LkbService, useValue: lkbService },
        { provide: AnalyticsService, useValue: analyticsStub },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    const fixture = TestBed.createComponent(LkbInsuranceComponent);
    fixture.detectChanges();
    return fixture;
  }

  // Only the on-screen numpad updates the number that is sent. A focusable field let a touch
  // screen open its own keyboard, and what was typed there showed in the field but was never sent.
  it('does not let the personnummer field be typed into directly', () => {
    const field: HTMLInputElement = render().nativeElement.querySelector('input[placeholder="ÅÅMMDD-XXXX"]');
    expect(field.readOnly).toBeTrue();
  });

  it('tells the visitor to check a number that cannot be right', () => {
    const fixture = render();
    fixture.componentInstance.searchValue = '811218-98';

    fixture.componentInstance.onSearch();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Kontrollera personnumret');
  });
});
