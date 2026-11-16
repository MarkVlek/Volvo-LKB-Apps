import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { HarmonyConfigService } from '../../../services/harmony-config.service';
import { LkbService } from '../../../services/lkb.service';
import { LkbCategory } from '../models/LkbCategory';
import { ChangeInterestModalComponent } from '../../../modals/change-interest-modal/change-interest-modal.component';

@Component({
  selector: 'app-lkb-categories',
  templateUrl: './lkb-categories.component.html',
  styleUrls: ['./lkb-categories.component.scss']
})
export class LkbCategoriesComponent implements OnInit, OnDestroy {
  @ViewChild('Nya', { static: false }) selektBox: ElementRef;
  showBackButton = false;
  headline: string = '';
  categoryName: string;
  categories: LkbCategory[];
  newLoading: boolean = false;
  selektLoading: boolean = false;
  allLoading: boolean = false;
  /** False until the startup inventory load has finished; the tiles stay locked until then. */
  loaded: boolean = false;
  private loadedSubscription: Subscription;

  public get router(): Router {
    return this._router;
  }
  public set router(value: Router) {
    this._router = value;
  }

  constructor(
    private lkbService: LkbService,
    private _router: Router,
    public configService: HarmonyConfigService,
    public dialog: MatDialog) { }

  ngOnInit(): void {
    this.headline = 'Leveransklara bilar';
    this.categories = this.lkbService.getCategoryTypes();
    this.newLoading = false;
    this.selektLoading = false;
    this.allLoading = false;
    // Opening a category before the inventory has arrived shows an empty list, so wait for it.
    this.loadedSubscription = this.lkbService.inventoryLoaded$.subscribe(loaded => this.loaded = loaded);
  }

  ngOnDestroy(): void {
    this.loadedSubscription?.unsubscribe();
  }

  setWaitToCorrectCategory(category: LkbCategory) {
    switch (category.name) {
      case ("Selekt"):
        this.selektLoading = true;
        break;
      case ("Nya"):
        this.newLoading = true;
        break;
      case ("Alla"):
        this.allLoading = true;
        break;
    }
  }
}
