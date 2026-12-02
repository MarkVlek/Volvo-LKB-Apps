import { BehaviorSubject } from 'rxjs';
import { LkbCategoriesComponent } from './lkb-categories.component';
import { LkbService } from '../../../services/lkb.service';

describe('LkbCategoriesComponent — waiting for the inventory', () => {

  function make() {
    const startScreenUnlocked$ = new BehaviorSubject<boolean>(false);
    const lkbService = { startScreenUnlocked$, getCategoryTypes: () => [] } as unknown as LkbService;
    const component = new LkbCategoriesComponent(lkbService, null, null, null);
    component.ngOnInit();
    return { component, startScreenUnlocked$ };
  }

  it('keeps the categories locked until the startup load has finished', () => {
    const { component, startScreenUnlocked$ } = make();
    expect(component.loaded).toBeFalse();

    startScreenUnlocked$.next(true);
    expect(component.loaded).toBeTrue();
  });

  it('stops listening once the page is gone', () => {
    const { component, startScreenUnlocked$ } = make();
    component.ngOnDestroy();
    startScreenUnlocked$.next(true);
    expect(component.loaded).toBeFalse();
  });
});
