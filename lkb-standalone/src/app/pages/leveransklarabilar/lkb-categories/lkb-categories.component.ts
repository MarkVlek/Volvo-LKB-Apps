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
  /** False until the inventory has loaded or 10 s have passed; the tiles stay locked until then. */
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
    // Wait for the inventory, but at most 10 s (the list page shows its own spinner after that).
    this.loadedSubscription = this.lkbService.startScreenUnlocked$.subscribe(loaded => this.loaded = loaded);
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
