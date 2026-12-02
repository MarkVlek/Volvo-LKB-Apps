import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { VolvoLeveransklarabilar } from '../models/LkbCategory';
import { LkbService } from '../../../services/lkb.service';

@Component({
  selector: 'app-lkb',
  templateUrl: './lkb.component.html',
  styleUrls: ['./lkb.component.scss']
})

export class LkbComponent implements OnInit, OnDestroy {
  /** True until the inventory load has finished; the start screen can unlock before that. */
  loading: boolean = true;
  onCars: boolean = true;
  cars: VolvoLeveransklarabilar[] = [];
  preChosenCategory: string = '';
  private loadedSubscription: Subscription;

  constructor(private activatedRoute: ActivatedRoute, public lkbService: LkbService) { }

  ngOnInit(): void {
    // An unconfigured screen legitimately has no inventory, so once the load has finished an empty
    // list means "nothing to show" rather than "still coming". Until then show a spinner, and only
    // build the list afterwards so the filters are made from the real inventory.
    this.loadedSubscription = this.lkbService.inventoryLoaded$.subscribe(loaded => {
      this.loading = !loaded;
      this.onCars = !loaded || this.lkbService.unfilteredCars.length > 0;
    });
  }

  ngOnDestroy(): void {
    this.loadedSubscription?.unsubscribe();
  }
}
