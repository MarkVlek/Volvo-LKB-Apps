import { BehaviorSubject } from 'rxjs';
import { LkbCategoriesComponent } from './lkb-categories.component';
import { LkbService } from '../../../services/lkb.service';

describe('LkbCategoriesComponent — waiting for the inventory', () => {

  function make() {
    const inventoryLoaded$ = new BehaviorSubject<boolean>(false);
    const lkbService = { inventoryLoaded$, getCategoryTypes: () => [] } as unknown as LkbService;
    const component = new LkbCategoriesComponent(lkbService, null, null, null);
    component.ngOnInit();
    return { component, inventoryLoaded$ };
  }

  it('keeps the categories locked until the startup load has finished', () => {
    const { component, inventoryLoaded$ } = make();
    expect(component.loaded).toBeFalse();

    inventoryLoaded$.next(true);
    expect(component.loaded).toBeTrue();
  });

  it('stops listening once the page is gone', () => {
    const { component, inventoryLoaded$ } = make();
    component.ngOnDestroy();
    inventoryLoaded$.next(true);
    expect(component.loaded).toBeFalse();
  });
});
