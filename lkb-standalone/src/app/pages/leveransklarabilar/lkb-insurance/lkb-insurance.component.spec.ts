import { of, throwError } from 'rxjs';
import { LkbInsuranceComponent } from './lkb-insurance.component';
import { LkbService } from '../../../services/lkb.service';
import { AnalyticsService } from '../../../services/analytics.service';

describe('LkbInsuranceComponent — quote result', () => {

  const analyticsStub = { track: () => { } } as unknown as AnalyticsService;

  function search(answer: any) {
    const lkbService = {
      getWaykeInsurance: () => answer,
      selectedCar: { manufacturer: 'Volvo', title: 'Volvo XC60' },
      showInsurance: false,
    } as unknown as LkbService;
    const component = new LkbInsuranceComponent(lkbService, analyticsStub);
    component.carBrand = 'Volvo';
    component.onSearch();
    return { component, lkbService };
  }

  function expectFailureShown({ component, lkbService }: ReturnType<typeof search>) {
    expect(component.error).toBeTrue();
    expect(component.showSpinner).toBeFalse();
    expect(lkbService.showInsurance).toBeFalse();
  }

  it('opens the result panel when insurances come back', () => {
    const { component, lkbService } = search(of(JSON.stringify(
      { successful: true, response: { insurances: [{ name: 'Helförsäkring', price: 512 }] } })));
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
    const lkbService = {
      getWaykeInsurance: () => throwError(() => new Error('404')),
      selectedCar: { manufacturer: 'Volvo', title: 'Volvo XC60' },
    } as unknown as LkbService;
    const component = new LkbInsuranceComponent(lkbService, analyticsStub);
    component.carBrand = 'Volvo';
    component.onSearch();
    expect(component.error).toBeTrue();

    (lkbService as any).getWaykeInsurance = () => of(JSON.stringify(
      { response: { insurances: [{ name: 'Halvförsäkring', price: 300 }] } }));
    component.onSearch();
    expect(component.error).toBeFalse();
  });
});
