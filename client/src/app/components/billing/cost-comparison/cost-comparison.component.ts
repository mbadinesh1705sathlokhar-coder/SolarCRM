import { Component, OnInit, inject, ChangeDetectorRef, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { VendorLedgerService } from '../../../services/vendor-ledger.service';
import { ProjectService } from '../../../services/project.service';
import { MasterListService } from '../../../services/master-list.service';
import { OfficeVendor } from '../../../services/office.service';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { SATHLOKHAR_LOGO_ICON_BASE64 } from '../../shared/po-wo-letterhead-modal/sathlokhar-letterhead-defaults';

export interface VendorColumn {
  id: string;
  name: string;
  contact: string;
  rank: string; // 'L1', 'L2', 'L3', etc.
  isCustomInput?: boolean;
}

export interface MaterialRow {
  id: string;
  sNo: number;
  name: string;
  unit: string;
  qty: number;
  rates: { [vendorId: string]: number | null };
  amounts: { [vendorId: string]: number | null };
  isManualAmount?: { [vendorId: string]: boolean };
}

export interface TermRow {
  id: string;
  sNo: number;
  termName: string;
  values: { [vendorId: string]: string };
}

export interface CostComparisonClientPayment {
  id: string;
  clientKey: string;
  clientName: string;
  siteId: string;
  bulkAmount: number;
  paidForMaterial: number;
}

export interface ClientExpenseBreakdown {
  poAmount: number;
  woAmount: number;
  pettyCashAmount: number;
  otherAmount: number;
  totalExpenses: number;
  poCount: number;
  woCount: number;
  pettyCashCount: number;
  otherCount: number;
  totalCount: number;
  poItems: any[];
  woItems: any[];
  pettyCashItems: any[];
  otherItems: any[];
  rawItems: any[];
}

@Component({
  selector: 'app-cost-comparison',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="cost-comparison-page p-3 p-md-4">
      <!-- Top Title & Action Bar -->
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
        <div>
          <div class="d-flex align-items-center gap-2">
            <span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1 rounded-2 fw-bold" style="font-size: 0.75rem;">
              BILLING &bull; COMPARISON SHEET
            </span>
            <span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 rounded-2" *ngIf="savedNotice">
              <i class="bi bi-check2-circle"></i> Saved Successfully
            </span>
          </div>
          <h4 class="fw-bold text-dark mt-1 mb-0 d-flex align-items-center gap-2">
            <i class="bi bi-bar-chart-steps text-danger"></i> Cost Comparison (Vendor Quote Matrix)
          </h4>
          <p class="text-muted small mb-0">
            Compare vendor materials, rates, supply terms, and link client receipts for material payments.
          </p>
        </div>

        <div class="d-flex flex-wrap align-items-center gap-2" *ngIf="activeTab === 'matrix'">
          <button type="button" class="btn btn-sm btn-outline-success shadow-xs fw-semibold" (click)="exportToExcel()">
            <i class="bi bi-file-earmark-excel-fill text-success"></i> Export Excel
          </button>
          <button type="button" class="btn btn-sm btn-danger shadow-sm fw-bold" (click)="exportToPdf()">
            <i class="bi bi-file-earmark-pdf-fill"></i> Extract to PDF (Screenshot Style)
          </button>
          <button type="button" class="btn btn-sm btn-primary shadow-sm fw-bold" (click)="saveComparison()" [disabled]="saving">
            <i class="bi bi-cloud-arrow-up-fill"></i> {{ saving ? 'Saving...' : (currentComparisonId ? 'Save & Update Quote' : 'Save Comparison') }}
          </button>
        </div>
      </div>

      <!-- View Mode Switcher: Cost Comparison Matrix vs Comparison History (Matching Screenshot 3) -->
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
        <div class="btn-group shadow-xs p-1 bg-white border rounded-3" role="group">
          <button type="button" class="btn btn-sm px-3.5 py-1.5 fw-bold rounded-2 transition-all d-inline-flex align-items-center gap-2"
            [ngClass]="activeTab === 'matrix' ? 'btn-primary shadow-sm text-white' : 'btn-light text-secondary border-0'"
            (click)="activeTab = 'matrix'">
            <i class="bi bi-bar-chart-steps"></i>
            <span>Cost Comparison Matrix</span>
          </button>
          <button type="button" class="btn btn-sm px-3.5 py-1.5 fw-bold rounded-2 transition-all d-inline-flex align-items-center gap-2"
            [ngClass]="activeTab === 'history' ? 'btn-primary shadow-sm text-white' : 'btn-light text-secondary border-0'"
            (click)="activeTab = 'history'">
            <i class="bi bi-clock-history"></i>
            <span>History Comparison / Quotes</span>
            <span class="badge rounded-pill px-2"
                  [ngClass]="activeTab === 'history' ? 'bg-white text-primary' : 'bg-primary text-white'">
              {{ savedComparisons.length }}
            </span>
          </button>
        </div>
      </div>

      <!-- Datalists for Autocomplete -->
      <datalist id="vendorDatalist">
        <option *ngFor="let vl of vendorList" [value]="vl.vendorName">
          {{ vl.vendorName }} ({{ vl.phoneNo || (vl.contactNo || '') }})
        </option>
      </datalist>

      <datalist id="projectOptionsList">
        <option value="Residential Sites"></option>
        <option value="Commercial Sites"></option>
        <option value="All Sites"></option>
        <option value="Others"></option>
      </datalist>

      <!-- Active Matrix Tab -->
      <div *ngIf="activeTab === 'matrix'">
        <!-- Loaded Quote Notification Alert -->
        <div *ngIf="loadedQuoteNotice" class="alert alert-info border border-info-subtle py-2 px-3 mb-3 d-flex align-items-center justify-content-between shadow-xs rounded-3">
          <div class="d-flex align-items-center gap-2">
            <i class="bi bi-info-circle-fill text-info fs-5"></i>
            <div>
              <span class="fw-bold">{{ loadedQuoteNotice }}</span>
              <span class="text-muted small ms-2">(Editing mode. Click "Save & Update Quote" to record changes).</span>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-xs btn-outline-primary py-0.5 px-2 fw-semibold" (click)="createNewComparison()">
              <i class="bi bi-plus-circle"></i> Clear / New Quote
            </button>
            <button type="button" class="btn-close shadow-none" (click)="loadedQuoteNotice = null"></button>
          </div>
        </div>

        <!-- Comparison Sheet Card (Styled to match Screenshot 4 exactly) -->
        <div class="card border-0 shadow rounded-4 overflow-hidden bg-white mb-4">
        <div class="card-body p-3 p-md-4">
          <!-- Cost Comparison Top Letterhead Banner Matching Screenshot -->
          <div class="d-flex flex-wrap justify-content-between align-items-center pb-3 mb-2">
            <div class="d-flex align-items-center gap-3">
              <img src="logo-icon.png" alt="Sathlokhar Emblem" style="height: 52px; object-fit: contain;">
              <div>
                <div class="fw-bold" style="color: #8c1d24; font-size: 1.25rem; letter-spacing: 0.5px; line-height: 1.15;">
                  SATHLOKHAR
                </div>
                <div class="fw-bold" style="color: #475569; font-size: 0.75rem; letter-spacing: 0.4px;">
                  SYNERGYS E&amp;C GLOBAL LIMITED
                </div>
                <div class="text-muted" style="font-size: 0.68rem; letter-spacing: 0.2px;">
                  Enduring Relationships &bull; EPC &amp; Infra Turnkey Contractors
                </div>
              </div>
            </div>

            <div class="text-md-end mt-2 mt-md-0">
              <h5 class="fw-bold text-dark mb-1" style="font-size: 1.15rem; letter-spacing: 0.5px;">
                SATHLOKHAR SYNERGYS E &amp; C GLOBAL LIMITED
              </h5>
              <div class="d-flex justify-content-md-end">
                <span class="badge rounded-pill text-white fw-bold px-3 py-1.5 shadow-xs"
                      style="background-color: #c92a2a; font-size: 0.76rem; letter-spacing: 0.5px;">
                  MATERIAL COST COMPARISON SHEET
                </span>
              </div>
            </div>
          </div>

          <!-- Project & Date Meta Bar (Matching Screenshot with bordered input containers) -->
          <div class="p-2.5 px-3 bg-white border border-dark rounded-2 mb-3 shadow-xs">
            <div class="row g-2 align-items-center">
              <div class="col-md-7 d-flex align-items-center gap-2">
                <div class="fw-bold text-dark font-mono text-nowrap" style="font-size: 0.88rem; line-height: 1.2;">
                  Project :
                </div>
                <select class="form-select form-select-sm fw-bold bg-white text-dark shadow-none cursor-pointer"
                        style="border: 1.5px solid #000; border-radius: 4px; height: 32px; font-size: 0.88rem; max-width: 230px;"
                        [(ngModel)]="selectedProjectConfig"
                        (ngModelChange)="onProjectConfigChange($event)">
                  <option *ngFor="let opt of projectConfigOptions" [value]="opt">{{ opt }}</option>
                </select>
                <input *ngIf="selectedProjectConfig === 'Others'"
                       type="text"
                       class="form-control form-control-sm fw-bold bg-white text-dark shadow-none"
                       style="border: 1.5px solid #000; border-radius: 4px; height: 32px; max-width: 250px; font-size: 0.88rem;"
                       [(ngModel)]="customProjectName"
                       (ngModelChange)="onCustomProjectNameChange($event)"
                       placeholder="Specify project name...">
              </div>
              <div class="col-md-5 d-flex align-items-center justify-content-md-end gap-2">
                <div class="fw-bold text-dark font-mono text-nowrap" style="font-size: 0.88rem;">
                  Date :
                </div>
                <input type="text"
                       class="form-control form-control-sm fw-bold bg-white font-mono text-center shadow-none text-dark"
                       style="max-width: 140px; border: 1.5px solid #000; border-radius: 4px; height: 32px;"
                       [(ngModel)]="comparisonDate"
                       placeholder="DD/MM/YYYY">
              </div>
            </div>
          </div>

          <!-- Material Search & Quick Filter Bar -->
          <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
            <div class="d-flex align-items-center gap-2" style="max-width: 360px; width: 100%;">
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-white text-muted border-dark">
                  <i class="bi bi-search"></i>
                </span>
                <input type="text"
                       class="form-control form-control-sm border-dark shadow-none"
                       [(ngModel)]="materialSearchQuery"
                       placeholder="Search material description...">
                <button *ngIf="materialSearchQuery"
                        type="button"
                        class="btn btn-outline-dark border-dark"
                        (click)="materialSearchQuery = ''"
                        title="Clear search">
                  ✕
                </button>
              </div>
            </div>

            <div class="d-flex align-items-center gap-2 ms-auto">
              <span class="small text-muted font-mono" *ngIf="materialSearchQuery">
                Showing {{ filteredMaterials.length }} of {{ materials.length }} materials
              </span>
              <button type="button"
                      class="btn btn-sm btn-outline-primary fw-bold py-1 px-2.5 d-flex align-items-center gap-1 shadow-none"
                      (click)="addVendorColumn()">
                <i class="bi bi-plus-circle-fill"></i> Add Vendor
              </button>
            </div>
          </div>

          <!-- Exact Grid Table (Matching Screenshot 4) -->
          <div class="table-responsive">
            <table class="table table-bordered border-dark align-middle mb-0 cc-table">
              <thead>
                <!-- Row 1 of Header: Main titles & Vendor Names (loaded from Vendor Ledger) -->
                <tr class="text-center align-middle bg-light" style="font-size: 0.82rem;">
                  <th rowspan="4" style="width: 45px;">S.No.</th>
                  <th rowspan="4" style="min-width: 250px;">Name of Material</th>
                  <th rowspan="4" style="width: 60px;">Unit</th>
                  <th rowspan="4" style="width: 70px;">Qty</th>

                  <!-- Vendor Column Headers (Span 2 for Rate & Amount) -->
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <th colspan="2" class="p-1 position-relative" [class.bg-danger-subtle]="v.rank === 'L1'" style="border-left: 2px solid #000;">
                      <div class="d-flex align-items-center justify-content-between px-1 gap-1">
                        <div class="flex-grow-1">
                          <!-- Dropdown loaded from Vendor Ledger -->
                          <select *ngIf="!v.isCustomInput"
                                  class="form-select form-select-sm fw-bolder text-center bg-transparent border-0 p-0 text-dark shadow-none cursor-pointer"
                                  style="font-size: 0.88rem; font-weight: 700; text-align-last: center;"
                                  [ngModel]="v.name"
                                  (ngModelChange)="onVendorDropdownSelected(v, $event)">
                            <option value="" disabled>-- Select Vendor --</option>
                            <option *ngFor="let vl of vendorList" [value]="vl.vendorName">
                              {{ vl.vendorName }}{{ getVendorPhone(vl) ? ' (' + getVendorPhone(vl) + ')' : '' }}
                            </option>
                            <option *ngIf="v.name && !isKnownVendor(v.name)" [value]="v.name">
                              {{ v.name }}
                            </option>
                            <option value="__custom__">+ Enter Custom Vendor...</option>
                          </select>
                          <!-- Custom input fallback -->
                          <div *ngIf="v.isCustomInput" class="d-flex align-items-center gap-1">
                            <input type="text"
                                   class="form-control form-control-sm fw-bolder text-center bg-white border border-dark p-0.5 text-dark"
                                   style="font-size: 0.84rem;"
                                   [(ngModel)]="v.name"
                                   (ngModelChange)="onVendorNameChanged(v)"
                                   placeholder="Vendor Name">
                            <button type="button"
                                    class="btn btn-xs btn-outline-secondary p-0 px-1"
                                    (click)="v.isCustomInput = false"
                                    title="Switch to dropdown selection">
                              <i class="bi bi-chevron-down" style="font-size: 0.65rem;"></i>
                            </button>
                          </div>
                        </div>
                        <button *ngIf="vendors.length > 1"
                                type="button"
                                class="btn-close btn-sm p-0 text-danger ms-1"
                                style="width: 12px; height: 12px; flex-shrink: 0;"
                                (click)="deleteVendorColumn(vIdx)"
                                title="Remove Vendor Column"></button>
                      </div>
                    </th>
                  </ng-container>
                </tr>

                <!-- Row 2 of Header: Contact / Phone Number (Auto-populated from Vendor Ledger) -->
                <tr class="text-center align-middle bg-light" style="font-size: 0.8rem;">
                  <ng-container *ngFor="let v of vendors">
                    <th colspan="2" class="p-1" style="border-left: 2px solid #000;">
                      <input type="text"
                             class="form-control form-control-sm font-mono text-center bg-transparent border-0 p-0 text-dark fw-semibold"
                             style="font-size: 0.8rem;"
                             [(ngModel)]="v.contact"
                             (ngModelChange)="onVendorContactChanged(v)"
                             (blur)="onVendorContactBlur(v)"
                             placeholder="Phone Number">
                    </th>
                  </ng-container>
                </tr>

                <!-- Row 3 of Header: Rank / Category (L1, L2, L3) -->
                <tr class="text-center align-middle bg-light" style="font-size: 0.82rem;">
                  <ng-container *ngFor="let v of vendors">
                    <th colspan="2" class="p-1 fw-bold text-center" style="border-left: 2px solid #000;">
                      <input type="text"
                             class="form-control form-control-sm fw-bolder text-center bg-transparent border-0 p-0"
                             [class.text-danger]="v.rank === 'L1'"
                             [(ngModel)]="v.rank"
                             placeholder="L1 / L2">
                    </th>
                  </ng-container>
                </tr>

                <!-- Row 4 of Header: Rate & Amount -->
                <tr class="text-center align-middle" style="font-size: 0.78rem; background-color: #f1f5f9;">
                  <ng-container *ngFor="let v of vendors">
                    <th style="width: 95px; border-left: 2px solid #000;">Rate</th>
                    <th style="width: 110px;">Amount</th>
                  </ng-container>
                </tr>
              </thead>

              <tbody>
                <!-- Material Rows -->
                <tr *ngFor="let row of filteredMaterials; let mIdx = index">
                  <!-- S.No with inline action buttons -->
                  <td class="text-center fw-bold font-mono position-relative p-1" style="vertical-align: middle;">
                    <div class="d-flex align-items-center justify-content-center gap-1">
                      <input type="number"
                             class="form-control form-control-sm text-center border-0 p-0 bg-transparent fw-bold font-mono"
                             style="width: 26px;"
                             [(ngModel)]="row.sNo">
                      <button *ngIf="materials.length > 1"
                              type="button"
                              class="btn-row-action text-danger fw-bold"
                              (click)="deleteMaterialRow(row)"
                              title="Delete row {{ row.sNo }}">✕</button>
                    </div>
                  </td>

                  <!-- Name of Material (multi-line textarea) -->
                  <td>
                    <textarea class="form-control form-control-sm border-0 p-1 bg-transparent"
                              rows="2"
                              [(ngModel)]="row.name"
                              placeholder="Enter material description..."></textarea>
                  </td>

                  <!-- Unit (from Add List UOM Measurements) -->
                  <td class="text-center p-1" style="width: 75px;">
                    <select class="form-select form-select-sm text-center border-0 p-0 bg-transparent font-mono fw-semibold cursor-pointer shadow-none"
                            style="font-size: 0.82rem; text-align-last: center;"
                            [(ngModel)]="row.unit">
                      <option *ngFor="let u of uomOptions" [value]="u">{{ u }}</option>
                      <option *ngIf="row.unit && !uomOptions.includes(row.unit)" [value]="row.unit">{{ row.unit }}</option>
                    </select>
                  </td>

                  <!-- Qty -->
                  <td class="text-center">
                    <input type="number"
                           class="form-control form-control-sm text-center border-0 p-0 bg-transparent fw-bold font-mono"
                           [(ngModel)]="row.qty"
                           (ngModelChange)="onQtyChanged(row)"
                           placeholder="0">
                  </td>

                  <!-- For each Vendor: Rate and Amount -->
                  <ng-container *ngFor="let v of vendors">
                    <!-- Rate -->
                    <td class="text-end" style="border-left: 2px solid #000;">
                      <input type="number"
                             class="form-control form-control-sm text-end border-0 p-0 bg-transparent font-mono"
                             [(ngModel)]="row.rates[v.id]"
                             (ngModelChange)="onRateChanged(row, v.id)"
                             placeholder="-">
                    </td>

                    <!-- Amount -->
                    <td class="text-end">
                      <input type="number"
                             class="form-control form-control-sm text-end border-0 p-0 bg-transparent fw-bold font-mono"
                             [class.text-danger]="v.rank === 'L1'"
                             [(ngModel)]="row.amounts[v.id]"
                             (ngModelChange)="onAmountManuallyChanged(row, v.id)"
                             placeholder="-">
                    </td>
                  </ng-container>
                </tr>

                <!-- Add New Material Row Interactive Bar (Directly Above Sub Total) -->
                <tr class="add-row-bar align-middle" style="background-color: #fef2f2; border-top: 1px dashed #ef4444; cursor: pointer;" (click)="addMaterialRow()">
                  <td class="text-center py-2">
                    <button type="button"
                            class="btn btn-sm btn-danger fw-bold p-0 d-inline-flex align-items-center justify-content-center shadow-xs"
                            style="width: 24px; height: 24px; border-radius: 4px;"
                            (click)="$event.stopPropagation(); addMaterialRow()"
                            title="Add S.No. {{ materials.length + 1 }}">
                      <i class="bi bi-plus-lg"></i>
                    </button>
                  </td>
                  <td colspan="3" class="py-2 px-3">
                    <div class="d-flex align-items-center gap-2">
                      <span class="fw-bold text-danger" style="font-size: 0.88rem;">
                        <i class="bi bi-plus-circle-fill me-1"></i> + Click to Add New Row (S.No. {{ materials.length + 1 }})
                      </span>
                      <span class="badge bg-danger-subtle text-danger border border-danger-subtle" style="font-size: 0.72rem;">
                        Add Material
                      </span>
                    </div>
                  </td>
                  <ng-container *ngFor="let v of vendors">
                    <td colspan="2" style="border-left: 2px solid #000;" class="text-center text-muted small py-2 font-mono">
                      -
                    </td>
                  </ng-container>
                </tr>

                <!-- Sub Total Row (Matching Screenshot 4) -->
                <tr class="fw-bolder align-middle" style="background-color: #f8fafc; border-top: 2px solid #000; border-bottom: 2px solid #000;">
                  <td colspan="4" class="text-start px-3 fw-bolder" style="font-size: 0.9rem;">
                    Sub Total
                  </td>
                  <ng-container *ngFor="let v of vendors">
                    <td style="border-left: 2px solid #000;"></td>
                    <td class="text-end font-mono fw-bolder px-2" [class.text-danger]="v.rank === 'L1'" style="font-size: 0.95rem;">
                      {{ formatSubTotal(v.id) }}
                    </td>
                  </ng-container>
                </tr>

                <!-- ======================================================== -->
                <!-- CLIENT PAYMENTS (Material Funding / Receipts from Clients) -->
                <!-- ======================================================== -->
                <tr class="align-middle" style="background-color: #eff6ff; border-top: 2px solid #3b82f6;">
                  <td colspan="4" class="px-3 py-2">
                    <div class="d-flex align-items-center justify-content-between">
                      <div class="d-flex align-items-center gap-2">
                        <i class="bi bi-wallet2 text-primary fw-bold"></i>
                        <span class="fw-bold text-primary" style="font-size: 0.88rem;">Client Payments (Receipts for Material)</span>
                        <span class="badge bg-primary text-white rounded-pill px-2" style="font-size: 0.7rem;">
                          {{ clientPayments.length }} Client{{ clientPayments.length === 1 ? '' : 's' }}
                        </span>
                      </div>
                      <button type="button" class="btn btn-sm btn-outline-primary fw-bold py-0 px-2 d-flex align-items-center gap-1 shadow-none" (click)="addClientPayment()">
                        <i class="bi bi-plus-circle-fill"></i> Add Client Payment
                      </button>
                    </div>
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" class="text-center font-mono small fw-bold text-primary" style="border-left: 2px solid #000;">
                      Material Payment Amount
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" class="text-center font-mono text-muted small" style="border-left: 2px solid #000;">
                      -
                    </td>
                  </ng-container>
                </tr>

                <!-- If no client payments added yet -->
                <tr *ngIf="clientPayments.length === 0" class="align-middle text-muted small bg-light">
                  <td colspan="4" class="px-3 py-2 text-muted fst-italic">
                    <i class="bi bi-info-circle me-1 text-primary"></i> No client payments linked yet. Click <strong>"Add Client Payment"</strong> to select clients and assign payments for this material.
                  </td>
                  <ng-container *ngFor="let v of vendors">
                    <td colspan="2" style="border-left: 2px solid #000;" class="text-center text-muted">-</td>
                  </ng-container>
                </tr>

                <!-- Each Client Payment Row -->
                <tr *ngFor="let cp of clientPayments; let cpIdx = index"
                    class="align-middle client-payment-row"
                    [style.background-color]="selectedClientExpenseKey === cp.clientKey ? '#e0f2fe' : '#f8fafc'"
                    style="cursor: pointer;"
                    (click)="selectClientForExpenses(cp)"
                    title="Click to view previous expenses for {{ cp.clientName || 'this client' }}">
                  <!-- S.No / clickable bullet -->
                  <td class="text-center fw-bold font-mono text-primary">
                    <button type="button"
                            class="btn btn-xs fw-bold px-2 py-0.5 rounded-pill shadow-xs"
                            [class.btn-primary]="selectedClientExpenseKey === cp.clientKey"
                            [class.btn-outline-primary]="selectedClientExpenseKey !== cp.clientKey"
                            (click)="$event.stopPropagation(); selectClientForExpenses(cp)"
                            title="View previous expenses for {{ cp.clientName }}">
                      CP{{ cpIdx + 1 }}
                      <i class="bi bi-clock-history ms-0.5" style="font-size: 0.68rem;"></i>
                    </button>
                  </td>

                  <!-- Client Selector (Searchable Dropdown / Popover) -->
                  <td colspan="2" class="position-relative p-1">
                    <div class="client-search-container position-relative d-flex align-items-center gap-1.5 w-100">
                      
                      <!-- Closed / Selected Button Trigger Box -->
                      <div class="d-flex align-items-center flex-grow-1 client-trigger-box p-1 px-2 rounded-2 border"
                           [class.border-primary]="activeSearchCpId === cp.id"
                           [class.bg-white]="activeSearchCpId === cp.id"
                           [class.shadow-xs]="activeSearchCpId === cp.id"
                           style="cursor: pointer; min-height: 28px;"
                           (click)="toggleClientSearch(cp, $event)"
                           title="Click to search and select client by name or Site ID">
                        
                        <i class="bi bi-search text-primary me-1.5" style="font-size: 0.78rem;"></i>
                        
                        <div class="flex-grow-1 text-truncate" style="min-width: 0;">
                          <span *ngIf="cp.clientName" class="fw-bold text-dark" style="font-size: 0.85rem;">
                            {{ cp.clientName }}
                          </span>
                          <span *ngIf="cp.siteId" class="badge bg-primary-subtle text-primary border border-primary-subtle font-mono ms-1 px-1.5 py-0.5" style="font-size: 0.7rem;">
                            {{ cp.siteId }}
                          </span>
                          <span *ngIf="!cp.clientName" class="text-muted fst-italic" style="font-size: 0.8rem;">
                            Search client / Site ID...
                          </span>
                        </div>

                        <i class="bi ms-1" [class.bi-chevron-down]="activeSearchCpId !== cp.id" [class.bi-chevron-up]="activeSearchCpId === cp.id" style="font-size: 0.7rem; color: #64748b;"></i>
                      </div>

                      <!-- Search Dropdown Popover Menu -->
                      <div *ngIf="activeSearchCpId === cp.id"
                           class="client-search-popover shadow-lg rounded-3 border bg-white position-absolute"
                           style="top: calc(100% + 4px); left: 0; min-width: 380px; max-width: 460px; z-index: 1060;"
                           (click)="$event.stopPropagation()">
                        
                        <!-- Search Box Header -->
                        <div class="p-2 border-bottom bg-light rounded-top-3">
                          <div class="input-group input-group-sm">
                            <span class="input-group-text bg-white border-end-0 text-primary">
                              <i class="bi bi-search"></i>
                            </span>
                            <input type="text"
                                   class="form-control border-start-0 border-end-0 ps-0 shadow-none fw-semibold"
                                   [value]="getClientSearchQuery(cp.id)"
                                   (input)="setClientSearchQuery(cp.id, $any($event.target).value)"
                                   placeholder="Search by client name or site ID (e.g. SP407)..."
                                   autofocus>
                            <button *ngIf="getClientSearchQuery(cp.id)"
                                    type="button"
                                    class="btn btn-outline-secondary border-start-0 bg-white"
                                    (click)="clearClientSearch(cp.id, $event)"
                                    title="Clear search">
                              ✕
                            </button>
                          </div>
                          <div class="d-flex align-items-center justify-content-between mt-1 px-1">
                            <small class="text-muted" style="font-size: 0.72rem;">
                              Showing {{ getFilteredClientOptions(cp).length }} of {{ clientPaymentOptions.length }} clients
                            </small>
                            <small class="text-primary fw-semibold cursor-pointer" style="font-size: 0.72rem;" (click)="closeClientSearch()">
                              Esc / Close ✕
                            </small>
                          </div>
                        </div>

                        <!-- Client Options Scrollable List -->
                        <div class="client-options-list" style="max-height: 250px; overflow-y: auto;">
                          <div *ngFor="let opt of getFilteredClientOptions(cp)"
                               class="client-option-item d-flex align-items-center justify-content-between p-2 px-3 border-bottom border-light cursor-pointer"
                               [class.selected-opt]="opt.key === cp.clientKey"
                               (click)="selectClientOption(cp, opt, $event)">
                            <div class="d-flex align-items-center gap-2 text-truncate me-2">
                              <span class="badge bg-primary-subtle text-primary border border-primary-subtle font-mono px-1.5 py-0.5" style="font-size: 0.74rem; min-width: 58px; text-align: center;">
                                {{ opt.siteId }}
                              </span>
                              <span class="fw-semibold text-dark text-truncate" style="font-size: 0.85rem;" [title]="opt.clientName">
                                {{ opt.clientName }}
                              </span>
                            </div>
                            <div class="text-end font-mono flex-shrink-0">
                              <span class="badge bg-light text-secondary border" style="font-size: 0.72rem;">
                                ₹ {{ opt.amount | number:'1.2-2' }}
                              </span>
                            </div>
                          </div>

                          <!-- No matches found -->
                          <div *ngIf="getFilteredClientOptions(cp).length === 0" class="p-3 text-center text-muted">
                            <i class="bi bi-info-circle text-secondary me-1"></i>
                            <span class="small">No client found matching "{{ getClientSearchQuery(cp.id) }}"</span>
                          </div>
                        </div>
                      </div>

                      <span *ngIf="getClientTotalExpenses(cp) > 0"
                            class="badge bg-warning-subtle text-dark border border-warning-subtle font-mono px-1.5 py-0.5"
                            style="font-size: 0.68rem; white-space: nowrap;"
                            title="Total previous expenses for this client">
                        Exp: ₹ {{ getClientTotalExpenses(cp) | number:'1.2-2' }}
                      </span>
                    </div>
                  </td>

                  <!-- Bulk Client Amount -->
                  <td class="text-center">
                    <span class="badge bg-light text-secondary border font-mono small" title="Total bulk receipts from this client">
                      Bulk: ₹ {{ cp.bulkAmount | number:'1.2-2' }}
                    </span>
                  </td>

                  <!-- Material Amount & Cancel Button -->
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" style="border-left: 2px solid #000;" class="p-1">
                      <div class="d-flex align-items-center justify-content-between gap-1 px-1">
                        <span class="small font-mono fw-semibold text-muted">₹</span>
                        <input type="number"
                               class="form-control form-control-sm text-end border-0 p-0 bg-transparent fw-bolder font-mono text-success"
                               style="max-width: 110px;"
                               [(ngModel)]="cp.paidForMaterial"
                               placeholder="0.00"
                               title="Amount client paid for this material">
                        <button type="button"
                                class="btn btn-sm btn-outline-danger border-0 p-0 px-1 text-danger fw-bold rounded-1"
                                style="line-height: 1; font-size: 0.9rem;"
                                (click)="removeClientPayment(cpIdx)"
                                title="Cancel this client payment amount">
                          ✕
                        </button>
                      </div>
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-muted small">
                      -
                    </td>
                  </ng-container>
                </tr>

                <!-- Total Client Payments Summary Row -->
                <tr *ngIf="clientPayments.length > 0" class="fw-bolder align-middle" style="background-color: #f0fdf4; border-top: 1px dashed #16a34a; border-bottom: 2px solid #000;">
                  <td colspan="3" class="text-end px-3 text-success fw-bold" style="font-size: 0.88rem;">
                    Total Client Payments for Material :
                  </td>
                  <td class="text-center font-mono text-secondary small fw-bold">
                    Bulk: ₹ {{ totalClientBulkAmount | number:'1.2-2' }}
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" class="text-end font-mono fw-bolder text-success px-2" style="border-left: 2px solid #000; font-size: 0.95rem;">
                      ₹ {{ totalClientPaidForMaterial | number:'1.2-2' }}
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-muted">
                      -
                    </td>
                  </ng-container>
                </tr>

                <!-- ======================================================== -->
                <!-- PREVIOUS EXPENSES OCCURRED FOR RESPECTIVE CLIENT PAYMENTS -->
                <!-- ======================================================== -->
                <tr *ngIf="clientPayments.length > 0" class="align-middle" style="background-color: #fefce8; border-top: 2px solid #eab308;">
                  <td colspan="4" class="px-3 py-2">
                    <div class="d-flex flex-column gap-2">
                      <!-- Row 1: Section Title, Active Client Badge, and Comparison Base Toggle -->
                      <div class="d-flex align-items-center justify-content-between flex-wrap gap-2">
                        <div class="d-flex align-items-center gap-1.5 flex-wrap">
                          <i class="bi bi-clock-history text-warning-emphasis fw-bold" style="font-size: 0.85rem;"></i>
                          <span class="fw-bold text-dark" style="font-size: 0.80rem;">
                            Previous Expenses Occurred for Client
                          </span>
                          <span *ngIf="activeSelectedClient && selectedClientExpenseKey !== 'ALL'"
                                class="badge bg-warning text-dark border border-warning fw-semibold px-2 py-0.5 text-truncate"
                                style="font-size: 0.66rem; max-width: 220px;"
                                [title]="activeSelectedClient.clientName + ' (' + activeSelectedClient.siteId + ')'">
                            {{ activeSelectedClient.clientName }} ({{ activeSelectedClient.siteId }})
                          </span>
                          <span *ngIf="selectedClientExpenseKey === 'ALL'"
                                class="badge bg-secondary text-white fw-bold px-2 py-0.5"
                                style="font-size: 0.66rem;">
                            All Linked Clients Combined
                          </span>
                          <span *ngIf="loadingExpenses" class="spinner-border spinner-border-sm text-warning" role="status" style="width: 12px; height: 12px;"></span>
                        </div>

                        <!-- Comparison Base Toggle (Bulk Receipts vs Material Allocation) -->
                        <div class="btn-group btn-group-sm shadow-xs" role="group">
                          <button type="button"
                                  class="btn btn-xs fw-semibold px-2 py-0.5"
                                  style="font-size: 0.66rem; height: 22px; line-height: 1;"
                                  [class.btn-dark]="expenseComparisonBase === 'bulk'"
                                  [class.btn-outline-dark]="expenseComparisonBase !== 'bulk'"
                                  (click)="expenseComparisonBase = 'bulk'"
                                  title="Compare against total bulk client payment receipts">
                            Bulk Receipts (₹ {{ (selectedClientExpenseKey === 'ALL' ? totalClientBulkAmount : (activeSelectedClient?.bulkAmount || 0)) | number:'1.2-2' }})
                          </button>
                          <button type="button"
                                  class="btn btn-xs fw-semibold px-2 py-0.5"
                                  style="font-size: 0.66rem; height: 22px; line-height: 1;"
                                  [class.btn-dark]="expenseComparisonBase === 'material'"
                                  [class.btn-outline-dark]="expenseComparisonBase !== 'material'"
                                  (click)="expenseComparisonBase = 'material'"
                                  title="Compare against material allocation amount">
                            Material Allocation (₹ {{ (selectedClientExpenseKey === 'ALL' ? totalClientPaidForMaterial : (activeSelectedClient?.paidForMaterial || 0)) | number:'1.2-2' }})
                          </button>
                        </div>
                      </div>

                      <!-- Row 2: Client Switcher Pills (Ultra compact small text, single-line, no big bubbles) -->
                      <div class="d-flex align-items-center gap-1.5 flex-wrap" *ngIf="clientPayments.length > 1">
                        <span class="text-muted fw-bold text-uppercase font-mono" style="font-size: 0.66rem; letter-spacing: 0.03em;">Client:</span>
                        <button *ngFor="let cp of clientPayments; let cIdx = index"
                                type="button"
                                class="btn btn-xs fw-semibold px-2 rounded-pill shadow-xs d-inline-flex align-items-center"
                                style="font-size: 0.66rem; height: 22px; line-height: 1; white-space: nowrap !important; max-width: 155px; border-width: 1px;"
                                [class.btn-warning]="selectedClientExpenseKey === cp.clientKey"
                                [class.btn-outline-secondary]="selectedClientExpenseKey !== cp.clientKey"
                                (click)="selectClientForExpenses(cp)"
                                [title]="cp.clientName + ' (' + cp.siteId + ')'">
                          <span class="text-truncate">{{ cp.clientName }} ({{ cp.siteId }})</span>
                        </button>
                        <button type="button"
                                class="btn btn-xs fw-semibold px-2 rounded-pill shadow-xs d-inline-flex align-items-center text-nowrap"
                                style="font-size: 0.66rem; height: 22px; line-height: 1; white-space: nowrap !important;"
                                [class.btn-warning]="selectedClientExpenseKey === 'ALL'"
                                [class.btn-outline-secondary]="selectedClientExpenseKey !== 'ALL'"
                                (click)="selectAllClientsForExpenses()">
                          All Combined
                        </button>
                      </div>
                    </div>
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" class="text-center font-mono small fw-bold text-warning-emphasis" style="border-left: 2px solid #000;">
                      Previous Expense Amount
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" class="text-center font-mono text-muted small" style="border-left: 2px solid #000;">
                      -
                    </td>
                  </ng-container>
                </tr>

                <!-- Row 1: Purchase Orders (P.O) -->
                <tr *ngIf="clientPayments.length > 0" class="align-middle bg-white">
                  <td class="text-center font-mono text-muted small fw-bold">PO</td>
                  <td colspan="3" class="px-3">
                    <div class="d-flex align-items-center justify-content-between">
                      <div class="d-flex align-items-center gap-2">
                        <span class="fw-semibold text-dark" style="font-size: 0.84rem;">Purchase Orders (P.O)</span>
                        <span class="badge bg-light text-secondary border font-mono small">
                          {{ activeExpenseSummary.poCount }} PO{{ activeExpenseSummary.poCount === 1 ? '' : 's' }}
                        </span>
                      </div>
                      <button *ngIf="activeExpenseSummary.poItems.length > 0"
                              type="button"
                              class="btn btn-link btn-xs text-decoration-none p-0 text-muted"
                              (click)="showPoDetails = !showPoDetails">
                        <i class="bi" [class.bi-chevron-down]="!showPoDetails" [class.bi-chevron-up]="showPoDetails"></i>
                        {{ showPoDetails ? 'Hide Details' : 'View Vouchers (' + activeExpenseSummary.poItems.length + ')' }}
                      </button>
                    </div>
                    <!-- Expandable PO Vouchers -->
                    <div *ngIf="showPoDetails && activeExpenseSummary.poItems.length > 0" class="mt-1 pt-1 border-top small font-mono bg-light rounded p-2">
                      <div *ngFor="let itm of activeExpenseSummary.poItems" class="d-flex justify-content-between text-muted py-0.5 border-bottom border-light">
                        <span>• {{ itm.formattedDate || itm.expenseDate }} | <strong>{{ itm.referenceNo || 'PO' }}</strong>: {{ itm.purpose || 'PO Purchase' }} ({{ itm.vendorName || 'Vendor' }})</span>
                        <span class="fw-bold text-dark">₹ {{ itm.amount | number:'1.2-2' }}</span>
                      </div>
                    </div>
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" style="border-left: 2px solid #000;" class="text-end font-mono fw-semibold px-2" style="font-size: 0.88rem;">
                      ₹ {{ activeExpenseSummary.poAmount | number:'1.2-2' }}
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-muted small">-</td>
                  </ng-container>
                </tr>

                <!-- Row 2: Work Orders (W.O) -->
                <tr *ngIf="clientPayments.length > 0" class="align-middle bg-white">
                  <td class="text-center font-mono text-muted small fw-bold">WO</td>
                  <td colspan="3" class="px-3">
                    <div class="d-flex align-items-center justify-content-between">
                      <div class="d-flex align-items-center gap-2">
                        <span class="fw-semibold text-dark" style="font-size: 0.84rem;">Work Orders (W.O)</span>
                        <span class="badge bg-light text-secondary border font-mono small">
                          {{ activeExpenseSummary.woCount }} WO{{ activeExpenseSummary.woCount === 1 ? '' : 's' }}
                        </span>
                      </div>
                      <button *ngIf="activeExpenseSummary.woItems.length > 0"
                              type="button"
                              class="btn btn-link btn-xs text-decoration-none p-0 text-muted"
                              (click)="showWoDetails = !showWoDetails">
                        <i class="bi" [class.bi-chevron-down]="!showWoDetails" [class.bi-chevron-up]="showWoDetails"></i>
                        {{ showWoDetails ? 'Hide Details' : 'View Vouchers (' + activeExpenseSummary.woItems.length + ')' }}
                      </button>
                    </div>
                    <!-- Expandable WO Vouchers -->
                    <div *ngIf="showWoDetails && activeExpenseSummary.woItems.length > 0" class="mt-1 pt-1 border-top small font-mono bg-light rounded p-2">
                      <div *ngFor="let itm of activeExpenseSummary.woItems" class="d-flex justify-content-between text-muted py-0.5 border-bottom border-light">
                        <span>• {{ itm.formattedDate || itm.expenseDate }} | <strong>{{ itm.referenceNo || 'WO' }}</strong>: {{ itm.purpose || 'WO Service' }}</span>
                        <span class="fw-bold text-dark">₹ {{ itm.amount | number:'1.2-2' }}</span>
                      </div>
                    </div>
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" style="border-left: 2px solid #000;" class="text-end font-mono fw-semibold px-2" style="font-size: 0.88rem;">
                      ₹ {{ activeExpenseSummary.woAmount | number:'1.2-2' }}
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-muted small">-</td>
                  </ng-container>
                </tr>

                <!-- Row 3: Petty Cash -->
                <tr *ngIf="clientPayments.length > 0" class="align-middle bg-white">
                  <td class="text-center font-mono text-muted small fw-bold">PC</td>
                  <td colspan="3" class="px-3">
                    <div class="d-flex align-items-center justify-content-between">
                      <div class="d-flex align-items-center gap-2">
                        <span class="fw-semibold text-dark" style="font-size: 0.84rem;">Petty Cash Expenses</span>
                        <span class="badge bg-light text-secondary border font-mono small">
                          {{ activeExpenseSummary.pettyCashCount }} Voucher{{ activeExpenseSummary.pettyCashCount === 1 ? '' : 's' }}
                        </span>
                      </div>
                      <button *ngIf="activeExpenseSummary.pettyCashItems.length > 0"
                              type="button"
                              class="btn btn-link btn-xs text-decoration-none p-0 text-muted"
                              (click)="showPcDetails = !showPcDetails">
                        <i class="bi" [class.bi-chevron-down]="!showPcDetails" [class.bi-chevron-up]="showPcDetails"></i>
                        {{ showPcDetails ? 'Hide Details' : 'View Vouchers (' + activeExpenseSummary.pettyCashItems.length + ')' }}
                      </button>
                    </div>
                    <!-- Expandable Petty Cash Vouchers -->
                    <div *ngIf="showPcDetails && activeExpenseSummary.pettyCashItems.length > 0" class="mt-1 pt-1 border-top small font-mono bg-light rounded p-2">
                      <div *ngFor="let itm of activeExpenseSummary.pettyCashItems" class="d-flex justify-content-between text-muted py-0.5 border-bottom border-light">
                        <span>• {{ itm.formattedDate || itm.expenseDate }} | <strong>{{ itm.referenceNo || 'PC' }}</strong>: {{ itm.purpose || 'Consumables' }}</span>
                        <span class="fw-bold text-dark">₹ {{ itm.amount | number:'1.2-2' }}</span>
                      </div>
                    </div>
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" style="border-left: 2px solid #000;" class="text-end font-mono fw-semibold px-2" style="font-size: 0.88rem;">
                      ₹ {{ activeExpenseSummary.pettyCashAmount | number:'1.2-2' }}
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-muted small">-</td>
                  </ng-container>
                </tr>

                <!-- Row 4: Other Site Expenses (if any) -->
                <tr *ngIf="clientPayments.length > 0 && activeExpenseSummary.otherAmount > 0" class="align-middle bg-white">
                  <td class="text-center font-mono text-muted small fw-bold">OTH</td>
                  <td colspan="3" class="px-3">
                    <div class="d-flex align-items-center gap-2">
                      <span class="fw-semibold text-dark" style="font-size: 0.84rem;">Other Site Expenses</span>
                      <span class="badge bg-light text-secondary border font-mono small">
                        {{ activeExpenseSummary.otherCount }} Voucher{{ activeExpenseSummary.otherCount === 1 ? '' : 's' }}
                      </span>
                    </div>
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" style="border-left: 2px solid #000;" class="text-end font-mono fw-semibold px-2" style="font-size: 0.88rem;">
                      ₹ {{ activeExpenseSummary.otherAmount | number:'1.2-2' }}
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-muted small">-</td>
                  </ng-container>
                </tr>

                <!-- Row 5: Total Previous Expenses Occurred -->
                <tr *ngIf="clientPayments.length > 0" class="fw-bold align-middle" style="background-color: #fef9c3; border-top: 1px dashed #ca8a04; border-bottom: 2px solid #000;">
                  <td colspan="3" class="text-end px-3 text-dark fw-bold" style="font-size: 0.88rem;">
                    Total Previous Expenses (PO + WO + Petty Cash) :
                  </td>
                  <td class="text-center font-mono text-muted small">
                    {{ activeExpenseSummary.totalCount }} Total Vouchers
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" style="border-left: 2px solid #000;" class="text-end font-mono fw-bolder text-danger px-2" style="font-size: 0.95rem;">
                      ₹ {{ activeExpenseSummary.totalExpenses | number:'1.2-2' }}
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-muted">-</td>
                  </ng-container>
                </tr>

                <!-- Row 6: Materials to be purchased (Client Payment - Previous Expenses) -->
                <tr *ngIf="clientPayments.length > 0"
                    class="fw-bolder align-middle"
                    [style.background-color]="clientExpenseBalance >= 0 ? '#f0fdf4' : '#fef2f2'"
                    [style.border-bottom]="clientExpenseBalance >= 0 ? '2px solid #16a34a' : '1px dashed #ef4444'">
                  <td colspan="3"
                      class="text-end px-3 fw-bold"
                      [class.text-success]="clientExpenseBalance >= 0"
                      [class.text-danger]="clientExpenseBalance < 0"
                      style="font-size: 0.92rem;">
                    <i class="bi bi-box-seam me-1"></i> Materials to be purchased :
                  </td>
                  <td class="text-center font-mono small text-secondary">
                    <span [class.text-danger]="clientExpenseBalance < 0">
                      (Payment ₹ {{ currentClientPaymentAmount | number:'1.2-2' }} − Expenses ₹ {{ activeExpenseSummary.totalExpenses | number:'1.2-2' }})
                    </span>
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0"
                        colspan="2"
                        style="border-left: 2px solid #000;"
                        class="text-end font-mono fw-bolder px-2"
                        [class.text-success]="clientExpenseBalance >= 0"
                        [class.text-danger]="clientExpenseBalance < 0"
                        style="font-size: 1rem;">
                      {{ clientExpenseBalance >= 0 ? '₹ ' : '- ₹ ' }}{{ Math.abs(clientExpenseBalance) | number:'1.2-2' }}
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-muted">-</td>
                  </ng-container>
                </tr>

                <!-- Row 7: Recoverable Amount from Client (Created on a NEW LINE when Client Payment goes minus) -->
                <tr *ngIf="clientPayments.length > 0 && isClientBalanceNegative"
                    class="fw-bolder align-middle text-white"
                    style="background-color: #dc2626; border-bottom: 2px solid #991b1b;">
                  <td colspan="3" class="text-end px-3 text-white fw-bold" style="font-size: 0.95rem; letter-spacing: 0.5px;">
                    <i class="bi bi-exclamation-triangle-fill text-warning me-1"></i> Recoverable Amount from Client :
                  </td>
                  <td class="text-center font-mono small text-white-50">
                    <span class="badge bg-white text-danger fw-bolder px-2 py-1 shadow-xs">
                      EXPENSES EXCEED CLIENT PAYMENT
                    </span>
                  </td>
                  <ng-container *ngFor="let v of vendors; let vIdx = index">
                    <td *ngIf="vIdx === 0" colspan="2" style="border-left: 2px solid #000;" class="text-end font-mono fw-bolder text-white px-2" style="font-size: 1.05rem;">
                      ₹ {{ recoverableAmountFromClient | number:'1.2-2' }}
                    </td>
                    <td *ngIf="vIdx > 0" colspan="2" style="border-left: 2px solid #000;" class="text-center font-mono text-white-50">-</td>
                  </ng-container>
                </tr>

                <!-- Terms & Conditions Rows (Matching Screenshot 4) -->
                <tr *ngFor="let t of terms; let tIdx = index" class="align-middle">
                  <td class="text-center fw-bold font-mono">
                    <input type="number"
                           class="form-control form-control-sm text-center border-0 p-0 bg-transparent fw-bold"
                           [(ngModel)]="t.sNo">
                  </td>
                  <td colspan="3">
                    <div class="d-flex align-items-center justify-content-between gap-1">
                      <input type="text"
                             class="form-control form-control-sm border-0 p-0 bg-transparent fw-semibold"
                             [(ngModel)]="t.termName">
                      <button *ngIf="terms.length > 1"
                              type="button"
                              class="btn-row-action text-danger fw-bold"
                              (click)="deleteTermRow(tIdx)"
                              title="Delete term">✕</button>
                    </div>
                  </td>
                  <ng-container *ngFor="let v of vendors">
                    <td colspan="2" class="text-center font-mono p-1 position-relative" style="border-left: 2px solid #000;">
                      
                      <!-- Dropdown Mode -->
                      <div *ngIf="!isTermCustom(t, v)" class="d-flex align-items-center justify-content-center gap-1 w-100">
                        <select class="form-select form-select-sm text-center bg-transparent border-0 p-0 font-mono shadow-none cursor-pointer fw-semibold text-dark"
                                style="font-size: 0.84rem; text-align-last: center;"
                                [ngModel]="t.values[v.id]"
                                (ngModelChange)="onTermDropdownChange(t, v, $event)">
                          <option value="" disabled>-- Select {{ t.termName }} --</option>
                          <option *ngFor="let opt of getTermOptions(t, v)" [value]="opt">
                            {{ opt }}
                          </option>
                          <option value="__custom__">+ Custom (Type manually)...</option>
                        </select>
                      </div>

                      <!-- Custom Input Mode -->
                      <div *ngIf="isTermCustom(t, v)" class="d-flex align-items-center justify-content-center gap-1 w-100 px-1">
                        <input type="text"
                               class="form-control form-control-sm text-center bg-white border border-secondary-subtle p-0.5 font-mono fw-semibold shadow-none text-dark"
                               style="font-size: 0.82rem;"
                               [(ngModel)]="t.values[v.id]"
                               placeholder="Type custom...">
                        <button type="button"
                                class="btn btn-xs btn-outline-secondary p-0 px-1"
                                style="font-size: 0.65rem; height: 22px;"
                                (click)="setTermCustomMode(t, v, false)"
                                title="Switch to dropdown options">
                          <i class="bi bi-chevron-down"></i>
                        </button>
                      </div>

                    </td>
                  </ng-container>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Add Rows & Terms Buttons -->
          <div class="d-flex flex-wrap align-items-center gap-2 mt-3 pt-2 border-top">
            <button type="button" class="btn btn-sm btn-outline-danger shadow-xs fw-semibold" (click)="addMaterialRow()">
              <i class="bi bi-plus"></i> Add Material Row
            </button>
            <button type="button" class="btn btn-sm btn-outline-secondary shadow-xs fw-semibold" (click)="addTermRow()">
              <i class="bi bi-plus"></i> Add Term Row
            </button>
            <button type="button" class="btn btn-sm btn-outline-primary shadow-xs fw-semibold" (click)="addClientPayment()">
              <i class="bi bi-wallet2"></i> Add Client Payment
            </button>
            <button type="button" class="btn btn-sm btn-outline-danger shadow-xs fw-semibold ms-auto" (click)="removeLastRow()" [disabled]="materials.length <= 1">
              <i class="bi bi-dash"></i> Remove Last Material Row
            </button>
          </div>

          <!-- Description / Comments Section (Matching Requirement) -->
          <div class="mt-4 pt-3 border-top border-dark">
            <div class="d-flex align-items-center gap-2 mb-1.5">
              <i class="bi bi-chat-left-text-fill text-danger"></i>
              <label class="fw-bold text-dark font-mono" style="font-size: 0.88rem;">
                Description / Comments :
              </label>
              <span class="text-muted small fst-italic">(Optional comments, notes, or supply remarks regarding this comparison)</span>
            </div>
            <textarea class="form-control form-control-sm border border-dark rounded-2 bg-white text-dark shadow-xs"
                      rows="3"
                      style="border: 1.5px solid #000 !important; font-size: 0.88rem;"
                      [(ngModel)]="commentsDescription"
                      placeholder="Enter any comments, supply specifications, notes or remarks regarding this cost comparison..."></textarea>
          </div>

          <!-- Footer Signatures (Matching Screenshot 4) -->
          <div class="d-flex justify-content-between align-items-center mt-4 pt-3 border-top border-dark font-mono fw-bold">
            <div class="d-flex align-items-center gap-2">
              <span>Prepared By</span>
              <input type="text"
                     class="form-control form-control-sm font-mono fw-bolder border-0 bg-light px-2"
                     style="width: 220px;"
                     [(ngModel)]="preparedBy"
                     placeholder="DINESH KUMAR">
            </div>

            <div class="d-flex align-items-center gap-2">
              <span>APPROVED BY</span>
              <input type="text"
                     class="form-control form-control-sm font-mono fw-bolder border-0 bg-light px-2 text-end"
                     style="width: 220px;"
                     [(ngModel)]="approvedBy"
                     placeholder="K KARTHIKEYAN">
            </div>
          </div>

        </div>
      </div>
    </div>

    <!-- History Tab: Comparison History / Saved Quotes View (Matching Screenshot 3) -->
    <div *ngIf="activeTab === 'history'" class="history-view-container">
      <!-- Search & Control Header for History -->
      <div class="card border-0 shadow-sm rounded-4 bg-white mb-3 p-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div class="d-flex align-items-center gap-2" style="max-width: 440px; width: 100%;">
            <div class="input-group input-group-sm">
              <span class="input-group-text bg-white text-muted border-secondary-subtle">
                <i class="bi bi-search"></i>
              </span>
              <input type="text"
                     class="form-control form-control-sm border-secondary-subtle shadow-none"
                     [(ngModel)]="historySearchQuery"
                     placeholder="Search quotes by project, vendor, quote ID, date...">
              <button *ngIf="historySearchQuery"
                      type="button"
                      class="btn btn-outline-secondary border-secondary-subtle"
                      (click)="historySearchQuery = ''">
                ✕
              </button>
            </div>
          </div>

          <div class="d-flex align-items-center ms-auto" style="gap: 3px;">
            <span class="text-muted small font-mono me-2">
              Showing {{ filteredHistory.length }} of {{ savedComparisons.length }} Quotes
            </span>
            <button type="button" class="btn btn-sm btn-primary fw-bold shadow-xs d-flex align-items-center gap-1" (click)="createNewComparison()">
              <i class="bi bi-plus-circle-fill"></i> Create New Comparison
            </button>
            <button type="button" class="btn btn-sm btn-primary fw-bold shadow-xs d-flex align-items-center gap-1" (click)="createNewComparison()">
              <i class="bi bi-plus-lg"></i> Create New Quote
            </button>
          </div>
        </div>
      </div>

      <!-- Empty State When No Comparisons Exist -->
      <div *ngIf="savedComparisons.length === 0" class="card border-0 shadow-sm rounded-4 bg-white p-5 text-center my-4">
        <div class="mb-3">
          <div class="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary-subtle text-primary" style="width: 72px; height: 72px;">
            <i class="bi bi-clock-history fs-1"></i>
          </div>
        </div>
        <h5 class="fw-bold text-dark mb-1">No Comparison History Saved Yet</h5>
        <p class="text-muted small mx-auto mb-3" style="max-width: 460px;">
          Build your vendor quote matrix and click <strong>"Save Comparison"</strong> to automatically record comparisons into this history ledger.
        </p>
        <div>
          <button type="button" class="btn btn-sm btn-primary fw-bold px-3 py-1.5 shadow-sm" (click)="activeTab = 'matrix'">
            <i class="bi bi-arrow-left me-1"></i> Go to Cost Comparison Matrix
          </button>
        </div>
      </div>

      <!-- History Table -->
      <div *ngIf="savedComparisons.length > 0" class="card border-0 shadow rounded-4 overflow-hidden bg-white mb-4">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0">
            <thead class="bg-light border-bottom">
              <tr class="text-secondary small fw-bold text-uppercase" style="letter-spacing: 0.5px; font-size: 0.76rem;">
                <th class="ps-3 py-3" style="width: 75px;"># Ref</th>
                <th class="py-3" style="width: 110px;">Date</th>
                <th class="py-3" style="width: 190px;">Project Name</th>
                <th class="py-3">Vendors Quoted &amp; Rates</th>
                <th class="py-3 text-end" style="width: 160px;">Lowest Quote (L1)</th>
                <th class="py-3 text-center" style="width: 110px;">Materials</th>
                <th class="py-3 text-center" style="width: 150px;">Client Receipts</th>
                <th class="py-3 text-center pe-3" style="width: 170px;">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let item of filteredHistory" class="border-bottom">
                <!-- Quote Reference ID -->
                <td class="ps-3 font-mono">
                  <span class="badge bg-secondary-subtle text-dark border font-mono fw-bold px-2 py-1">
                    #{{ item.id }}
                  </span>
                </td>

                <!-- Date -->
                <td class="font-mono text-dark fw-semibold small">
                  {{ item.comparisonDate || '-' }}
                </td>

                <!-- Project Name -->
                <td>
                  <div class="fw-bold text-dark" style="font-size: 0.92rem;">
                    {{ item.projectName }}
                  </div>
                  <div class="text-muted small font-mono" *ngIf="item.preparedBy" style="font-size: 0.74rem;">
                    Prepared by {{ item.preparedBy }}
                  </div>
                </td>

                <!-- Vendors Quoted -->
                <td>
                  <div class="d-flex flex-wrap gap-1">
                    <ng-container *ngFor="let v of item.vendors">
                      <span *ngIf="v.name"
                            class="badge rounded-pill border px-2 py-1 font-mono"
                            [ngClass]="v.rank === 'L1' ? 'bg-success-subtle text-success border-success fw-bold' : 'bg-light text-secondary border-secondary-subtle'">
                        {{ v.rank }}: {{ v.name }}
                        <span *ngIf="getItemSubTotal(item, v.id) > 0" class="ms-1">
                          (₹ {{ getItemSubTotal(item, v.id) | number:'1.2-2' }})
                        </span>
                      </span>
                    </ng-container>
                    <span *ngIf="!item.vendors || item.vendors.length === 0" class="text-muted fst-italic small">
                      No vendors recorded
                    </span>
                  </div>
                </td>

                <!-- Lowest Quote (L1) -->
                <td class="text-end font-mono">
                  <div *ngIf="getItemL1Vendor(item) as l1" class="fw-bold text-success" style="font-size: 0.95rem;">
                    ₹ {{ l1.amount | number:'1.2-2' }}
                    <div class="text-muted small fw-normal font-sans" style="font-size: 0.72rem;">
                      {{ l1.vendor.name || 'L1 Vendor' }}
                    </div>
                  </div>
                  <div *ngIf="!getItemL1Vendor(item)" class="text-muted small">-</div>
                </td>

                <!-- Materials Count -->
                <td class="text-center font-mono">
                  <span class="badge bg-light text-dark border px-2 py-1">
                    {{ item.materials?.length || 0 }} Items
                  </span>
                </td>

                <!-- Client Receipts -->
                <td class="text-center font-mono">
                  <span *ngIf="item.clientPayments && item.clientPayments.length > 0"
                        class="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1">
                    {{ item.clientPayments.length }} Client{{ item.clientPayments.length === 1 ? '' : 's' }}
                    (₹ {{ getClientPaymentsTotal(item) | number:'1.2-2' }})
                  </span>
                  <span *ngIf="!item.clientPayments || item.clientPayments.length === 0" class="text-muted small">-</span>
                </td>

                <!-- Actions -->
                <td class="text-center pe-3">
                  <div class="d-flex align-items-center justify-content-center gap-1">
                    <button type="button"
                            class="btn btn-sm btn-primary fw-bold px-2 py-1 d-flex align-items-center gap-1 shadow-xs"
                            (click)="loadComparisonIntoMatrix(item)"
                            title="Open / Edit this quote in Comparison Matrix">
                      <i class="bi bi-pencil-square"></i> Open
                    </button>
                    <button type="button"
                            class="btn btn-sm btn-outline-danger px-2 py-1 shadow-xs"
                            (click)="exportHistoryItemToPdf(item)"
                            title="Export PDF statement">
                      <i class="bi bi-file-earmark-pdf"></i>
                    </button>
                    <button type="button"
                            class="btn btn-sm btn-outline-success px-2 py-1 shadow-xs"
                            (click)="exportHistoryItemToExcel(item)"
                            title="Export Excel sheet">
                      <i class="bi bi-file-earmark-excel"></i>
                    </button>
                    <button type="button"
                            class="btn btn-sm btn-outline-danger px-1.5 py-1 shadow-xs"
                            (click)="deleteComparison(item.id, $event)"
                            title="Delete this quote from history">
                      <i class="bi bi-trash3"></i>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
    </div>
  `,
  styles: [`
    .cost-comparison-page {
      background-color: #f8fafc;
      min-height: 100vh;
    }
    .cc-table {
      border: 2px solid #000;
    }
    .cc-table th, .cc-table td {
      border: 1px solid #000;
    }
    .cc-table input:focus, .cc-table textarea:focus, .cc-table select:focus {
      background-color: #fef08a !important;
      outline: none;
      box-shadow: none;
    }
    .font-mono {
      font-family: SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
    }
    .btn-row-action {
      background: none;
      border: none;
      padding: 0 2px;
      font-size: 0.75rem;
      line-height: 1;
      opacity: 0.65;
      cursor: pointer;
      border-radius: 2px;
    }
    .btn-row-action:hover {
      opacity: 1;
      background-color: #e2e8f0;
    }
    .add-row-bar {
      transition: background-color 0.15s ease;
    }
    .add-row-bar:hover {
      background-color: #fee2e2 !important;
    }
    .client-trigger-box {
      background-color: #f8fafc;
      transition: all 0.15s ease-in-out;
      border-color: #cbd5e1;
    }
    .client-trigger-box:hover {
      background-color: #ffffff;
      border-color: #2563eb !important;
      box-shadow: 0 1px 3px rgba(0,0,0,0.08);
    }
    .client-search-popover {
      animation: popoverFadeIn 0.15s ease-out;
    }
    @keyframes popoverFadeIn {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .client-option-item {
      transition: background-color 0.12s ease;
    }
    .client-option-item:hover {
      background-color: #f0f7ff !important;
    }
    .client-option-item.selected-opt {
      background-color: #e0f2fe;
      border-left: 3px solid #0284c7;
    }
    .cursor-pointer {
      cursor: pointer;
    }
  `]
})
export class CostComparisonComponent implements OnInit {
  private http = inject(HttpClient);
  private vendorLedgerService = inject(VendorLedgerService);
  private projectService = inject(ProjectService);
  private masterListService = inject(MasterListService);
  private cdr = inject(ChangeDetectorRef);

  private apiUrl = 'http://localhost:2000/api/billing/cost-comparisons';
  private storageKey = 'solar_cost_comparison_v1';
  private historyStorageKey = 'solar_cost_comparison_history_v1';

  activeTab: 'matrix' | 'history' = 'matrix';
  savedComparisons: any[] = [];
  historySearchQuery: string = '';
  currentComparisonId: number | string | null = null;
  loadedQuoteNotice: string | null = null;

  projectName = 'Residential Sites';
  projectConfigOptions: string[] = ['Residential Sites', 'Commercial Sites', 'All Sites', 'Others'];
  selectedProjectConfig: string = 'Residential Sites';
  customProjectName: string = '';
  comparisonDate = this.getTodayFormatted();
  commentsDescription: string = '';

  // UOM measurements loaded from Office -> Add List
  uomOptions: string[] = [
    'Nos', 'Meter', 'Sets', 'KW', 'Box', 'Sqmm', 'LS', 'Kg', 'Watts', 'Pcs', 'Pair', 'Packet', 'Coil', 'Trip', 'Lot', 'Sqft', 'Rmtr'
  ];

  preparedBy = 'DINESH KUMAR';
  approvedBy = 'K KARTHIKEYAN';

  saving = false;
  savedNotice = false;

  vendorList: (OfficeVendor & { contactNo?: string })[] = [];
  clientPaymentOptions: { key: string; clientName: string; siteId: string; amount: number }[] = [];

  vendors: VendorColumn[] = [
    { id: 'v1', name: '', contact: '', rank: 'L1' },
    { id: 'v2', name: '', contact: '', rank: 'L2' },
    { id: 'v3', name: '', contact: '', rank: 'L3' }
  ];

  Math = Math;
  selectedClientExpenseKey = '';
  clientExpensesMap: { [key: string]: ClientExpenseBreakdown } = {};
  loadingExpenses = false;
  showPoDetails = false;
  showWoDetails = false;
  showPcDetails = false;
  expenseComparisonBase: 'bulk' | 'material' = 'bulk';

  materials: MaterialRow[] = [];
  terms: TermRow[] = [];
  clientPayments: CostComparisonClientPayment[] = [];

  // Search state
  activeSearchCpId: string | null = null;
  clientSearchQueries: { [cpId: string]: string } = {};
  materialSearchQuery: string = '';

  get filteredMaterials(): MaterialRow[] {
    const q = (this.materialSearchQuery || '').trim().toLowerCase();
    if (!q) return this.materials;
    return this.materials.filter(m => (m.name || '').toLowerCase().includes(q));
  }

  ngOnInit(): void {
    // Default to today's date on every refresh
    this.comparisonDate = this.getTodayFormatted();
    this.loadUomOptions();
    this.loadVendors();
    this.loadClientsAndPayments();
    this.loadHistory();
    // On refresh, all materials, rates, qty, amounts should be clean & empty
    this.resetToEmptyComparison();
  }

  loadUomOptions(): void {
    this.masterListService.getList('UOM measurements').subscribe({
      next: (res) => {
        if (res?.data?.items && res.data.items.length > 0) {
          this.uomOptions = res.data.items;
          this.materials.forEach(m => {
            if (!m.unit) m.unit = this.uomOptions[0] || 'Nos';
          });
          this.cdr.markForCheck();
        }
      },
      error: () => {
        this.masterListService.getAllLists().subscribe({
          next: (allRes) => {
            if (allRes?.data) {
              const uom = allRes.data.find(l => {
                const t = (l.title || '').toLowerCase().replace(/[s_-]+/g, '');
                return t === 'uommeasurements' || t === 'uom';
              });
              if (uom && uom.items && uom.items.length > 0) {
                this.uomOptions = uom.items;
                this.materials.forEach(m => {
                  if (!m.unit) m.unit = this.uomOptions[0] || 'Nos';
                });
                this.cdr.markForCheck();
              }
            }
          }
        });
      }
    });
  }

  createEmptyMaterialRow(sNo: number = 1): MaterialRow {
    const rates: { [vendorId: string]: number | null } = {};
    const amounts: { [vendorId: string]: number | null } = {};
    this.vendors.forEach(v => {
      rates[v.id] = null;
      amounts[v.id] = null;
    });
    return {
      id: 'm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      sNo: sNo,
      name: '',
      unit: this.uomOptions[0] || 'Nos',
      qty: null as any,
      rates,
      amounts
    };
  }

  resetToEmptyComparison(): void {
    try {
      localStorage.removeItem(this.storageKey);
    } catch (e) {}

    this.selectedProjectConfig = 'Residential Sites';
    this.projectName = 'Residential Sites';
    this.customProjectName = '';
    this.comparisonDate = this.getTodayFormatted();
    this.preparedBy = 'DINESH KUMAR';
    this.approvedBy = 'K KARTHIKEYAN';
    this.commentsDescription = '';

    this.vendors = [
      { id: 'v1', name: '', contact: '', rank: 'L1' },
      { id: 'v2', name: '', contact: '', rank: 'L2' },
      { id: 'v3', name: '', contact: '', rank: 'L3' }
    ];

    // Fresh empty row ready for typing
    this.materials = [this.createEmptyMaterialRow(1)];

    this.terms = [
      { id: 't1', sNo: 1, termName: 'Delivery Period', values: { v1: '', v2: '', v3: '' } },
      { id: 't2', sNo: 2, termName: 'Transportation charges', values: { v1: '', v2: '', v3: '' } },
      { id: 't3', sNo: 3, termName: 'GST - 18%', values: { v1: '', v2: '', v3: '' } },
      { id: 't4', sNo: 4, termName: 'Payment Terms', values: { v1: '', v2: '', v3: '' } }
    ];

    this.clientPayments = [];
    this.cdr.markForCheck();
  }

  // Format today's date as DD/MM/YYYY
  getTodayFormatted(): string {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  getVendorPhone(vl: any): string {
    if (!vl) return '';
    return (vl.phoneNo || vl.phone_no || vl.phoneNumber || vl.contactNo || vl.contact || vl.mobile || '').trim();
  }

  findVendorMatch(name: string): (OfficeVendor & { description?: string }) | undefined {
    if (!name || !this.vendorList || this.vendorList.length === 0) return undefined;
    const raw = name.trim().toLowerCase();
    if (!raw) return undefined;

    // 1. Direct case-insensitive match
    const exact = this.vendorList.find(vl => (vl.vendorName || '').trim().toLowerCase() === raw);
    if (exact) return exact;

    // 2. Normalized alphanumeric match (strip prefixes like M/s., punctuation, spaces)
    const normalize = (s: string) => (s || '')
      .toLowerCase()
      .replace(/^m\/s\.?\s*/i, '')
      .replace(/[^a-z0-9]/g, '');

    const normQuery = normalize(name);
    if (!normQuery) return undefined;

    const normExact = this.vendorList.find(vl => normalize(vl.vendorName) === normQuery);
    if (normExact) return normExact;

    // 3. Prefix match (e.g. "VARDHAMAN SOLAR-SO" and "VARDHAMAN SOLAR SOLUTIONS")
    const prefixMatch = this.vendorList.find(vl => {
      const n = normalize(vl.vendorName);
      return n.length >= 4 && normQuery.length >= 4 && (n.startsWith(normQuery) || normQuery.startsWith(n));
    });
    if (prefixMatch) return prefixMatch;

    // 4. Token overlap match (multi-word match)
    const queryTokens = raw.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
    if (queryTokens.length > 0) {
      let bestMatch: any = null;
      let maxScore = 0;
      for (const vl of this.vendorList) {
        const vTokens = (vl.vendorName || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
        let score = 0;
        for (const qt of queryTokens) {
          if (vTokens.some(vt => vt === qt || (vt.startsWith(qt) && qt.length >= 3) || (qt.startsWith(vt) && vt.length >= 3))) {
            score++;
          }
        }
        if (score > maxScore && score >= Math.min(2, queryTokens.length)) {
          maxScore = score;
          bestMatch = vl;
        }
      }
      if (bestMatch) return bestMatch;
    }

    // 5. Substring match
    return this.vendorList.find(vl => {
      const n = normalize(vl.vendorName);
      return n.length >= 5 && (n.includes(normQuery) || normQuery.includes(n));
    });
  }

  syncAllVendorsFromLedger(): void {
    if (!this.vendorList || this.vendorList.length === 0) return;
    this.vendors.forEach(v => {
      if (v.name) {
        const matched = this.findVendorMatch(v.name);
        if (matched) {
          const phone = this.getVendorPhone(matched);
          if (phone && (!v.contact || v.contact.trim() !== phone)) {
            v.contact = phone;
          }
          this.syncVendorPaymentTerms(v);
        }
      }
    });
    this.cdr.markForCheck();
  }

  // Two-way sync: Update phone number back into Vendor Ledger database
  private contactSyncTimeouts: { [vendorId: string]: any } = {};

  onVendorContactChanged(v: VendorColumn): void {
    if (!v.name) return;
    if (this.contactSyncTimeouts[v.id]) {
      clearTimeout(this.contactSyncTimeouts[v.id]);
    }
    this.contactSyncTimeouts[v.id] = setTimeout(() => {
      this.syncContactToVendorLedger(v);
    }, 1000);
  }

  onVendorContactBlur(v: VendorColumn): void {
    if (this.contactSyncTimeouts[v.id]) {
      clearTimeout(this.contactSyncTimeouts[v.id]);
    }
    this.syncContactToVendorLedger(v);
  }

  syncContactToVendorLedger(v: VendorColumn): void {
    if (!v.name) return;
    const phone = (v.contact || '').trim();
    if (!phone) return;
    const matched = this.findVendorMatch(v.name);
    if (matched && matched.id) {
      const currentPhone = this.getVendorPhone(matched);
      if (currentPhone !== phone) {
        matched.phoneNo = phone;
        (matched as any).phone_no = phone;
        this.vendorLedgerService.updateVendor(matched.id, { phoneNo: phone }).subscribe({
          next: () => {
            console.log(`Phone synced to Vendor Ledger for ${matched.vendorName}: ${phone}`);
          },
          error: (err) => console.warn('Failed to sync vendor phone to backend:', err)
        });
      }
    }
  }

  // Load vendors from Vendor Ledger
  loadVendors(): void {
    this.vendorLedgerService.getVendors().subscribe({
      next: (res) => {
        if (res.success && res.data && res.data.length > 0) {
          this.vendorList = res.data;
          this.syncAllVendorsFromLedger();
        } else {
          this.fallbackVendorList();
        }
      },
      error: () => {
        this.fallbackVendorList();
      }
    });
  }

  private fallbackVendorList(): void {
    this.vendorList = [
      { id: 1, vendorName: 'DAHANUKAR', category: 'Structures', phoneNo: '9049103252' },
      { id: 2, vendorName: 'VRM Structures', category: 'Structures', phoneNo: '98847 80789' },
      { id: 3, vendorName: 'FINE LINE ENGINEERS', category: 'Structures', phoneNo: '9840012345' },
      { id: 4, vendorName: 'DVR POWER ENGINEERING', category: 'Electrical', phoneNo: '9840112233' },
      { id: 5, vendorName: 'Delhivery Freight Logistics', category: 'Logistics', phoneNo: '1800100200' },
      { id: 6, vendorName: 'Waaree Energies Ltd', category: 'Solar Modules', phoneNo: '9876543210' },
      { id: 7, vendorName: 'Luminous Solar Inverters', category: 'Inverters', phoneNo: '9876543211' }
    ] as any;
    this.syncAllVendorsFromLedger();
  }

  isKnownVendor(name: string): boolean {
    if (!name) return false;
    return this.vendorList.some(vl => (vl.vendorName || '').trim().toLowerCase() === name.trim().toLowerCase());
  }

  onVendorDropdownSelected(v: VendorColumn, selectedName: string): void {
    if (selectedName === '__custom__') {
      v.isCustomInput = true;
      v.name = '';
      v.contact = '';
      this.cdr.markForCheck();
      return;
    }
    v.name = selectedName;
    v.isCustomInput = false;
    const matched = this.findVendorMatch(selectedName);
    if (matched) {
      const phone = this.getVendorPhone(matched);
      if (phone) {
        v.contact = phone;
      }
      this.syncVendorPaymentTerms(v);
    }
    this.cdr.markForCheck();
  }

  onProjectConfigChange(val: string): void {
    this.selectedProjectConfig = val;
    if (val === 'Others') {
      this.projectName = this.customProjectName.trim() || 'Others';
    } else {
      this.projectName = val;
    }
    this.cdr.markForCheck();
  }

  onCustomProjectNameChange(val: string): void {
    this.customProjectName = val;
    if (this.selectedProjectConfig === 'Others') {
      this.projectName = val.trim() || 'Others';
    }
  }

  syncProjectConfigFromProjectName(): void {
    if (this.projectName === 'Commercial Sites' || this.projectName === 'Residential Sites') {
      this.selectedProjectConfig = this.projectName;
      this.customProjectName = '';
    } else if (this.projectName === 'Others') {
      this.selectedProjectConfig = 'Others';
      this.customProjectName = '';
    } else if (this.projectName) {
      this.selectedProjectConfig = 'Others';
      this.customProjectName = this.projectName;
    } else {
      this.selectedProjectConfig = 'Commercial Sites';
      this.projectName = 'Commercial Sites';
    }
  }

  // When vendor name is changed/selected, auto-populate phone number
  onVendorNameChanged(v: VendorColumn): void {
    if (!v.name) return;
    const matched = this.findVendorMatch(v.name);
    if (matched) {
      v.name = matched.vendorName;
      const phone = this.getVendorPhone(matched);
      if (phone) {
        v.contact = phone;
      }
      this.syncVendorPaymentTerms(v);
    }
    this.cdr.markForCheck();
  }

  // Load clients and receipts from Client Payments and Project Master
  loadClientsAndPayments(): void {
    this.projectService.getPayments().subscribe({
      next: (res) => {
        const map = new Map<string, { key: string; clientName: string; siteId: string; amount: number }>();
        if (res.success && res.data && res.data.length > 0) {
          for (const p of res.data) {
            const siteId = p.siteId || 'SP-000';
            const clientName = p.clientName || 'Client';
            const key = `${clientName}_${siteId}`;
            const existing = map.get(key);
            const amt = Number(p.amount) || 0;
            if (existing) {
              existing.amount += amt;
            } else {
              map.set(key, { key, clientName, siteId, amount: amt });
            }
          }
        }

        // Also fetch project master projects to ensure all clients and sites are searchable
        this.projectService.getProjects().subscribe({
          next: (pRes) => {
            if (pRes.success && pRes.data) {
              for (const proj of pRes.data) {
                if (!proj.siteId) continue;
                const siteId = proj.siteId;
                const clientName = proj.clientName || siteId;
                const key = `${clientName}_${siteId}`;
                if (!map.has(key)) {
                  map.set(key, {
                    key,
                    clientName,
                    siteId,
                    amount: Number(proj.received) || 0
                  });
                }
              }
            }
            if (map.size > 0) {
              this.clientPaymentOptions = Array.from(map.values()).sort((a, b) => a.clientName.localeCompare(b.clientName));
            } else {
              this.fallbackClientOptions();
            }
            this.cdr.markForCheck();
          },
          error: () => {
            if (map.size > 0) {
              this.clientPaymentOptions = Array.from(map.values()).sort((a, b) => a.clientName.localeCompare(b.clientName));
            } else {
              this.fallbackClientOptions();
            }
            this.cdr.markForCheck();
          }
        });
      },
      error: () => {
        this.fallbackClientOptions();
      }
    });
  }

  private fallbackClientOptions(): void {
    this.clientPaymentOptions = [
      { key: 'Residential Sites_SP-001', clientName: 'Residential Sites', siteId: 'SP-001', amount: 125000 },
      { key: 'Tata Power Solar_SP-042', clientName: 'Tata Power Solar', siteId: 'SP-042', amount: 350000 },
      { key: 'Adani Green Site_SP-015', clientName: 'Adani Green Site', siteId: 'SP-015', amount: 480000 },
      { key: 'Shri Ram Rooftop_SP-088', clientName: 'Shri Ram Rooftop', siteId: 'SP-088', amount: 95000 },
      { key: 'Commercial Villa_SP-104', clientName: 'Commercial Villa', siteId: 'SP-104', amount: 210000 }
    ];
    this.cdr.markForCheck();
  }

  // --- SEARCHABLE CLIENT DROPDOWN METHODS ---
  openClientSearch(cp: CostComparisonClientPayment, event?: MouseEvent): void {
    if (event) {
      event.stopPropagation();
    }
    this.activeSearchCpId = cp.id;
    if (this.clientSearchQueries[cp.id] === undefined) {
      this.clientSearchQueries[cp.id] = '';
    }
    this.cdr.markForCheck();
  }

  toggleClientSearch(cp: CostComparisonClientPayment, event?: MouseEvent): void {
    if (event) {
      event.stopPropagation();
    }
    if (this.activeSearchCpId === cp.id) {
      this.activeSearchCpId = null;
    } else {
      this.openClientSearch(cp);
    }
  }

  closeClientSearch(): void {
    this.activeSearchCpId = null;
    this.cdr.markForCheck();
  }

  getClientSearchQuery(cpId: string): string {
    return this.clientSearchQueries[cpId] || '';
  }

  setClientSearchQuery(cpId: string, val: string): void {
    this.clientSearchQueries[cpId] = val;
    this.cdr.markForCheck();
  }

  clearClientSearch(cpId: string, event?: MouseEvent): void {
    if (event) {
      event.stopPropagation();
    }
    this.clientSearchQueries[cpId] = '';
    this.cdr.markForCheck();
  }

  getFilteredClientOptions(cp: CostComparisonClientPayment): { key: string; clientName: string; siteId: string; amount: number }[] {
    const q = (this.clientSearchQueries[cp.id] || '').trim().toLowerCase();
    if (!q) {
      return this.clientPaymentOptions;
    }
    return this.clientPaymentOptions.filter(opt => {
      const name = (opt.clientName || '').toLowerCase();
      const site = (opt.siteId || '').toLowerCase();
      return name.includes(q) || site.includes(q);
    });
  }

  selectClientOption(cp: CostComparisonClientPayment, opt: { key: string; clientName: string; siteId: string; amount: number }, event?: MouseEvent): void {
    if (event) {
      event.stopPropagation();
    }
    cp.clientKey = opt.key;
    cp.clientName = opt.clientName;
    cp.siteId = opt.siteId;
    cp.bulkAmount = opt.amount;
    if (!cp.paidForMaterial || cp.paidForMaterial === 0) {
      cp.paidForMaterial = this.getSubTotal(this.vendors[0]?.id) || opt.amount;
    }
    this.selectedClientExpenseKey = cp.clientKey;
    if (cp.siteId) {
      this.loadExpensesForClient(cp.siteId, cp.clientKey);
    }
    this.activeSearchCpId = null;
    this.clientSearchQueries[cp.id] = '';
    this.cdr.markForCheck();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.client-search-container')) {
      if (this.activeSearchCpId !== null) {
        this.activeSearchCpId = null;
        this.cdr.markForCheck();
      }
    }
  }

  // Client Payments Actions
  addClientPayment(): void {
    const defaultOpt = this.clientPaymentOptions[0];
    const newCp: CostComparisonClientPayment = {
      id: 'cp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      clientKey: defaultOpt ? defaultOpt.key : '',
      clientName: defaultOpt ? defaultOpt.clientName : '',
      siteId: defaultOpt ? defaultOpt.siteId : '',
      bulkAmount: defaultOpt ? defaultOpt.amount : 0,
      paidForMaterial: this.getSubTotal(this.vendors[0]?.id) || 15642
    };
    this.clientPayments.push(newCp);
    this.selectedClientExpenseKey = newCp.clientKey;
    this.activeSearchCpId = newCp.id;
    this.clientSearchQueries[newCp.id] = '';
    if (newCp.siteId) {
      this.loadExpensesForClient(newCp.siteId, newCp.clientKey);
    }
    this.cdr.markForCheck();
  }

  removeClientPayment(idx: number): void {
    this.clientPayments.splice(idx, 1);
    this.cdr.markForCheck();
  }

  onClientPaymentSelected(cp: CostComparisonClientPayment): void {
    const opt = this.clientPaymentOptions.find(o => o.key === cp.clientKey);
    if (opt) {
      cp.clientName = opt.clientName;
      cp.siteId = opt.siteId;
      cp.bulkAmount = opt.amount;
      if (!cp.paidForMaterial || cp.paidForMaterial === 0) {
        cp.paidForMaterial = this.getSubTotal(this.vendors[0]?.id) || opt.amount;
      }
      this.selectedClientExpenseKey = cp.clientKey;
      if (cp.siteId) {
        this.loadExpensesForClient(cp.siteId, cp.clientKey);
      }
    }
    this.cdr.markForCheck();
  }

  // --- PREVIOUS CLIENT EXPENSES (PO / WO / PETTY CASH) ---
  loadExpensesForClient(siteId: string, clientKey?: string): void {
    if (!siteId) return;
    const key = clientKey || siteId;
    this.loadingExpenses = true;

    this.projectService.getExpenses({ siteId }).subscribe({
      next: (res) => {
        this.loadingExpenses = false;
        let items: any[] = res?.success && res.data ? res.data : [];

        // If direct siteId query returned empty, try fallback match on cached expenses
        if (items.length === 0) {
          const cached = this.projectService.getCachedExpenses() || [];
          const cleanSite = siteId.replace(/[-_\s:]/g, '').toLowerCase();
          const matched = cached.filter(e => {
            const eSite = (e.siteId || '').replace(/[-_\s:]/g, '').toLowerCase();
            return eSite.includes(cleanSite) || cleanSite.includes(eSite);
          });
          if (matched.length > 0) items = matched;
        }

        let poAmount = 0;
        let woAmount = 0;
        let pettyCashAmount = 0;
        let otherAmount = 0;
        const poItems: any[] = [];
        const woItems: any[] = [];
        const pettyCashItems: any[] = [];
        const otherItems: any[] = [];

        items.forEach((e: any) => {
          const amt = Number(e.amount) || 0;
          const pt = String(e.paymentThrough || '').toUpperCase().trim();
          const ref = String(e.referenceNo || '').toUpperCase().trim();

          if (pt.includes('P.O') || pt === 'PO' || ref.startsWith('PO-') || ref.includes('/PO-')) {
            poAmount += amt;
            poItems.push(e);
          } else if (pt.includes('W.O') || pt === 'WO' || ref.startsWith('WO-') || ref.includes('/WO-')) {
            woAmount += amt;
            woItems.push(e);
          } else if (pt.includes('PETTY') || ref.startsWith('PC-') || ref.startsWith('PC')) {
            pettyCashAmount += amt;
            pettyCashItems.push(e);
          } else {
            otherAmount += amt;
            otherItems.push(e);
          }
        });

        const totalExpenses = poAmount + woAmount + pettyCashAmount + otherAmount;

        this.clientExpensesMap[key] = {
          poAmount,
          woAmount,
          pettyCashAmount,
          otherAmount,
          totalExpenses,
          poCount: poItems.length,
          woCount: woItems.length,
          pettyCashCount: pettyCashItems.length,
          otherCount: otherItems.length,
          totalCount: items.length,
          poItems,
          woItems,
          pettyCashItems,
          otherItems,
          rawItems: items
        };
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingExpenses = false;
        this.clientExpensesMap[key] = {
          poAmount: 0,
          woAmount: 0,
          pettyCashAmount: 0,
          otherAmount: 0,
          totalExpenses: 0,
          poCount: 0,
          woCount: 0,
          pettyCashCount: 0,
          otherCount: 0,
          totalCount: 0,
          poItems: [],
          woItems: [],
          pettyCashItems: [],
          otherItems: [],
          rawItems: []
        };
        this.cdr.markForCheck();
      }
    });
  }

  loadAllLinkedClientsExpenses(): void {
    this.clientPayments.forEach(cp => {
      if (cp.siteId) {
        this.loadExpensesForClient(cp.siteId, cp.clientKey);
      }
    });
    if (!this.selectedClientExpenseKey && this.clientPayments.length > 0) {
      this.selectedClientExpenseKey = this.clientPayments[0].clientKey;
    }
    this.cdr.markForCheck();
  }

  selectClientForExpenses(cp: CostComparisonClientPayment): void {
    this.selectedClientExpenseKey = cp.clientKey;
    if (!this.clientExpensesMap[cp.clientKey] && cp.siteId) {
      this.loadExpensesForClient(cp.siteId, cp.clientKey);
    }
    this.cdr.markForCheck();
  }

  selectAllClientsForExpenses(): void {
    this.selectedClientExpenseKey = 'ALL';
    this.loadAllLinkedClientsExpenses();
    this.cdr.markForCheck();
  }

  getClientTotalExpenses(cp: CostComparisonClientPayment): number {
    const exp = this.clientExpensesMap[cp.clientKey] || this.clientExpensesMap[cp.siteId];
    return exp ? exp.totalExpenses : 0;
  }

  get activeSelectedClient(): CostComparisonClientPayment | undefined {
    if (!this.clientPayments || this.clientPayments.length === 0) return undefined;
    return this.clientPayments.find(cp => cp.clientKey === this.selectedClientExpenseKey) || this.clientPayments[0];
  }

  get currentClientPaymentAmount(): number {
    if (this.selectedClientExpenseKey === 'ALL') {
      return this.expenseComparisonBase === 'material' ? this.totalClientPaidForMaterial : this.totalClientBulkAmount;
    }
    const cp = this.activeSelectedClient;
    if (!cp) return 0;
    return this.expenseComparisonBase === 'material' ? (Number(cp.paidForMaterial) || 0) : (Number(cp.bulkAmount) || 0);
  }

  get activeExpenseSummary(): ClientExpenseBreakdown {
    if (this.selectedClientExpenseKey === 'ALL') {
      let poAmount = 0, woAmount = 0, pettyCashAmount = 0, otherAmount = 0;
      let poCount = 0, woCount = 0, pettyCashCount = 0, otherCount = 0;
      let poItems: any[] = [], woItems: any[] = [], pettyCashItems: any[] = [], otherItems: any[] = [];

      this.clientPayments.forEach(cp => {
        const exp = this.clientExpensesMap[cp.clientKey] || this.clientExpensesMap[cp.siteId];
        if (exp) {
          poAmount += exp.poAmount;
          woAmount += exp.woAmount;
          pettyCashAmount += exp.pettyCashAmount;
          otherAmount += exp.otherAmount;
          poCount += exp.poCount;
          woCount += exp.woCount;
          pettyCashCount += exp.pettyCashCount;
          otherCount += exp.otherCount;
          poItems = poItems.concat(exp.poItems);
          woItems = woItems.concat(exp.woItems);
          pettyCashItems = pettyCashItems.concat(exp.pettyCashItems);
          otherItems = otherItems.concat(exp.otherItems);
        }
      });

      return {
        poAmount,
        woAmount,
        pettyCashAmount,
        otherAmount,
        totalExpenses: poAmount + woAmount + pettyCashAmount + otherAmount,
        poCount,
        woCount,
        pettyCashCount,
        otherCount,
        totalCount: poCount + woCount + pettyCashCount + otherCount,
        poItems,
        woItems,
        pettyCashItems,
        otherItems,
        rawItems: poItems.concat(woItems, pettyCashItems, otherItems)
      };
    }

    const cp = this.activeSelectedClient;
    if (cp) {
      const exp = this.clientExpensesMap[cp.clientKey] || this.clientExpensesMap[cp.siteId];
      if (exp) return exp;
    }

    return {
      poAmount: 0,
      woAmount: 0,
      pettyCashAmount: 0,
      otherAmount: 0,
      totalExpenses: 0,
      poCount: 0,
      woCount: 0,
      pettyCashCount: 0,
      otherCount: 0,
      totalCount: 0,
      poItems: [],
      woItems: [],
      pettyCashItems: [],
      otherItems: [],
      rawItems: []
    };
  }

  get clientExpenseBalance(): number {
    return this.currentClientPaymentAmount - this.activeExpenseSummary.totalExpenses;
  }

  get isClientBalanceNegative(): boolean {
    return this.clientExpenseBalance < 0;
  }

  get recoverableAmountFromClient(): number {
    return this.isClientBalanceNegative ? Math.abs(this.clientExpenseBalance) : 0;
  }

  get totalClientBulkAmount(): number {
    return this.clientPayments.reduce((sum, cp) => sum + (Number(cp.bulkAmount) || 0), 0);
  }

  get totalClientPaidForMaterial(): number {
    return this.clientPayments.reduce((sum, cp) => sum + (Number(cp.paidForMaterial) || 0), 0);
  }

  loadSavedOrSampleComparison(): void {
    try {
      const cached = localStorage.getItem(this.storageKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.materials && parsed.materials.length > 0) {
          this.projectName = parsed.projectName || this.projectName;
          this.comparisonDate = parsed.comparisonDate || this.getTodayFormatted();
          this.preparedBy = parsed.preparedBy || this.preparedBy;
          this.approvedBy = parsed.approvedBy || this.approvedBy;
          this.vendors = parsed.vendors || this.vendors;
          this.materials = parsed.materials || [];
          this.terms = parsed.terms || [];
          this.clientPayments = parsed.clientPayments || [];
          this.loadAllLinkedClientsExpenses();
          return;
        }
      }
    } catch (e) {}

    this.resetToScreenshotSample();
    this.syncProjectConfigFromProjectName();
  }

  // Pre-fill exact sample rows matching Screenshot 4
  resetToScreenshotSample(): void {
    this.projectName = 'Residential Sites';
    this.comparisonDate = this.getTodayFormatted();
    this.preparedBy = 'DINESH KUMAR';
    this.approvedBy = 'K KARTHIKEYAN';

    this.vendors = [
      { id: 'v1', name: 'DAHANUKAR', contact: '9049103252', rank: 'L1' },
      { id: 'v2', name: 'VRM Structures', contact: '98847 80789', rank: 'L2' },
      { id: 'v3', name: '', contact: '', rank: 'L3' }
    ];

    this.materials = [
      {
        id: 'm1',
        sNo: 1,
        name: 'TPS Short Rail Assembly\nAluminium Alloy 6063 T6',
        unit: 'Nos',
        qty: 114,
        rates: { v1: 94.00, v2: null, v3: null },
        amounts: { v1: 10716.00, v2: null, v3: null }
      },
      {
        id: 'm2',
        sNo: 2,
        name: 'TPS Mid Clip/End Clip Assembly AL 6063 T6 35mm',
        unit: 'Nos',
        qty: 114,
        rates: { v1: 34.00, v2: null, v3: null },
        amounts: { v1: 3876.00, v2: null, v3: null }
      },
      {
        id: 'm3',
        sNo: 3,
        name: 'Freight (By Delhivery)',
        unit: 'LS',
        qty: 1,
        rates: { v1: 1050.00, v2: null, v3: null },
        amounts: { v1: 1050.00, v2: null, v3: null }
      },
      {
        id: 'm4',
        sNo: 4,
        name: '1 125mm Height and 300mm length120\n2End Clamp 35mm24\n3Mid Clamp 3596\n4T Nut 10mm120\n5Allen Bolt M8*20120\n6EPDM 80240\n7Blind Rivet480',
        unit: 'LS',
        qty: 120,
        rates: { v1: null, v2: 275.00, v3: null },
        amounts: { v1: null, v2: 33000.00, v3: null }
      }
    ];

    this.terms = [
      {
        id: 't1',
        sNo: 1,
        termName: 'Delivery Period',
        values: { v1: 'Immediate', v2: 'Immediate', v3: '' }
      },
      {
        id: 't2',
        sNo: 2,
        termName: 'Transportation charges',
        values: { v1: 'Excluded', v2: 'Excluded', v3: '' }
      },
      {
        id: 't3',
        sNo: 3,
        termName: 'GST -18%',
        values: { v1: 'Extra', v2: 'Extra', v3: '' }
      },
      {
        id: 't4',
        sNo: 4,
        termName: 'Payment Terms',
        values: { v1: '100% Advance', v2: '100% BEFORE DISPATCH', v3: '' }
      }
    ];

    this.clientPayments = [
      {
        id: 'cp_sample_1',
        clientKey: 'Residential Sites_SP-001',
        clientName: 'Residential Sites',
        siteId: 'SP-001',
        bulkAmount: 125000,
        paidForMaterial: 15642
      }
    ];
    this.loadAllLinkedClientsExpenses();
    this.cdr.markForCheck();
  }

  // Material Row Actions
  addMaterialRow(): void {
    const nextSNo = this.materials.length > 0
      ? Math.max(...this.materials.map(m => Number(m.sNo) || 0)) + 1
      : 1;
    const rates: { [vendorId: string]: number | null } = {};
    const amounts: { [vendorId: string]: number | null } = {};
    this.vendors.forEach(v => {
      rates[v.id] = null;
      amounts[v.id] = null;
    });

    this.materials.push({
      id: 'm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      sNo: nextSNo,
      name: '',
      unit: this.uomOptions[0] || 'Nos',
      qty: null as any,
      rates,
      amounts
    });
    this.cdr.markForCheck();
  }

  insertMaterialRowAfter(index: number): void {
    const rates: { [vendorId: string]: number | null } = {};
    const amounts: { [vendorId: string]: number | null } = {};
    this.vendors.forEach(v => {
      rates[v.id] = null;
      amounts[v.id] = null;
    });

    this.materials.splice(index + 1, 0, {
      id: 'm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      sNo: index + 2,
      name: '',
      unit: 'Nos',
      qty: 1,
      rates,
      amounts
    });
    // Re-sequence S.No
    this.materials.forEach((m, idx) => m.sNo = idx + 1);
    this.cdr.markForCheck();
  }

  deleteMaterialRow(target: MaterialRow | number): void {
    if (this.materials.length <= 1) return;
    const index = typeof target === 'number' ? target : this.materials.indexOf(target);
    if (index >= 0 && index < this.materials.length) {
      this.materials.splice(index, 1);
      this.materials.forEach((m, idx) => m.sNo = idx + 1);
      this.cdr.markForCheck();
    }
  }

  removeLastRow(): void {
    if (this.materials.length > 1) {
      this.materials.pop();
      this.cdr.markForCheck();
    }
  }

  // Vendor Column Actions
  addVendorColumn(): void {
    const nextNum = this.vendors.length + 1;
    const newId = 'v' + nextNum + '_' + Date.now();
    this.vendors.push({
      id: newId,
      name: `Vendor ${nextNum}`,
      contact: '',
      rank: `L${nextNum}`
    });

    // Initialize for all rows
    this.materials.forEach(m => {
      m.rates[newId] = null;
      m.amounts[newId] = null;
    });
    this.terms.forEach(t => {
      t.values[newId] = '';
    });
    this.cdr.markForCheck();
  }

  deleteVendorColumn(idx: number): void {
    if (this.vendors.length <= 1) return;
    const vId = this.vendors[idx].id;
    this.vendors.splice(idx, 1);
    this.materials.forEach(m => {
      delete m.rates[vId];
      delete m.amounts[vId];
    });
    this.terms.forEach(t => {
      delete t.values[vId];
    });
    this.cdr.markForCheck();
  }

  // Term Row Actions & Dynamic Dropdowns
  termCustomModes: { [cellKey: string]: boolean } = {};

  getTermType(termName: string): 'delivery' | 'transport' | 'gst' | 'payment' | 'other' {
    const norm = (termName || '').toLowerCase().trim();
    if (norm.includes('delivery')) return 'delivery';
    if (norm.includes('transport')) return 'transport';
    if (norm.includes('gst')) return 'gst';
    if (norm.includes('payment')) return 'payment';
    return 'other';
  }

  getVendorPaymentTerms(v: VendorColumn): string[] {
    const termsSet = new Set<string>();

    // 1. If this specific vendor has creditDays in vendorList, put that first
    if (v.name) {
      const vNameNorm = v.name.trim().toLowerCase();
      const matched = this.vendorList.find(vl => (vl.vendorName || '').trim().toLowerCase() === vNameNorm);
      if (matched && matched.creditDays) {
        const raw = matched.creditDays.trim();
        const formatted = (raw.toLowerCase().includes('credit') || raw.toLowerCase().includes('advance') || raw.toLowerCase().includes('immediate'))
          ? raw
          : `${raw} Credit`;
        termsSet.add(formatted);
      }
    }

    // 2. Add other unique creditDays from all vendors in vendorList
    this.vendorList.forEach(vl => {
      if (vl.creditDays) {
        const raw = vl.creditDays.trim();
        if (raw && raw !== '-' && raw.toLowerCase() !== 'null') {
          const formatted = (raw.toLowerCase().includes('credit') || raw.toLowerCase().includes('advance') || raw.toLowerCase().includes('immediate'))
            ? raw
            : `${raw} Credit`;
          termsSet.add(formatted);
        }
      }
    });

    // 3. Common industry solar vendor payment terms defaults
    const defaults = [
      '30 Days Credit',
      '15 Days Credit',
      '45 Days Credit',
      '60 Days Credit',
      '100% Advance',
      '100% Before Dispatch',
      'Immediate'
    ];
    defaults.forEach(d => termsSet.add(d));

    return Array.from(termsSet);
  }

  getTermOptions(t: TermRow, v: VendorColumn): string[] {
    const type = this.getTermType(t.termName);
    switch (type) {
      case 'delivery':
        return ['Immediate', 'Delay'];
      case 'transport':
        return ['Included', 'Excluded'];
      case 'gst':
        return ['Included', 'Excluded', 'Extra'];
      case 'payment':
        return this.getVendorPaymentTerms(v);
      default:
        return ['Included', 'Excluded', 'Not Applicable'];
    }
  }

  isTermCustom(t: TermRow, v: VendorColumn): boolean {
    const cellKey = `${t.id}_${v.id}`;
    if (this.termCustomModes[cellKey] !== undefined) {
      return this.termCustomModes[cellKey];
    }
    const val = (t.values[v.id] || '').trim();
    if (!val || val === '-') {
      return false;
    }
    const options = this.getTermOptions(t, v);
    return !options.some(opt => opt.toLowerCase() === val.toLowerCase());
  }

  onTermDropdownChange(t: TermRow, v: VendorColumn, selectedVal: string): void {
    const cellKey = `${t.id}_${v.id}`;
    if (selectedVal === '__custom__') {
      this.termCustomModes[cellKey] = true;
      if (t.values[v.id] === '__custom__') {
        t.values[v.id] = '';
      }
    } else {
      this.termCustomModes[cellKey] = false;
      t.values[v.id] = selectedVal;
    }
    this.cdr.markForCheck();
  }

  setTermCustomMode(t: TermRow, v: VendorColumn, isCustom: boolean): void {
    const cellKey = `${t.id}_${v.id}`;
    this.termCustomModes[cellKey] = isCustom;
    this.cdr.markForCheck();
  }

  syncVendorPaymentTerms(v: VendorColumn): void {
    if (!v.name) return;
    const vNameNorm = v.name.trim().toLowerCase();
    const matched = this.vendorList.find(vl => (vl.vendorName || '').trim().toLowerCase() === vNameNorm);
    if (matched && matched.creditDays) {
      const raw = matched.creditDays.trim();
      const formatted = (raw.toLowerCase().includes('credit') || raw.toLowerCase().includes('advance') || raw.toLowerCase().includes('immediate'))
        ? raw
        : `${raw} Credit`;
      const ptTerm = this.terms.find(t => this.getTermType(t.termName) === 'payment');
      if (ptTerm && (!ptTerm.values[v.id] || ptTerm.values[v.id] === '-' || ptTerm.values[v.id] === '')) {
        ptTerm.values[v.id] = formatted;
      }
    }
  }

  addTermRow(): void {
    const nextSNo = this.terms.length + 1;
    const values: { [vendorId: string]: string } = {};
    this.vendors.forEach(v => values[v.id] = '');
    this.terms.push({
      id: 't_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      sNo: nextSNo,
      termName: 'New Term',
      values
    });
    this.cdr.markForCheck();
  }

  deleteTermRow(index: number): void {
    if (this.terms.length <= 1) return;
    this.terms.splice(index, 1);
    this.terms.forEach((t, idx) => t.sNo = idx + 1);
    this.cdr.markForCheck();
  }

  // Calculation logic
  onQtyChanged(row: MaterialRow): void {
    this.vendors.forEach(v => {
      const rate = row.rates[v.id];
      if (rate !== null && rate !== undefined && !(row.isManualAmount && row.isManualAmount[v.id])) {
        row.amounts[v.id] = Number(row.qty) * Number(rate);
      }
    });
    this.cdr.markForCheck();
  }

  onRateChanged(row: MaterialRow, vendorId: string): void {
    const rate = row.rates[vendorId];
    if (rate !== null && rate !== undefined && rate !== ('' as any)) {
      row.amounts[vendorId] = (Number(row.qty) || 0) * Number(rate);
    } else {
      row.amounts[vendorId] = null;
    }
    this.cdr.markForCheck();
  }

  onAmountManuallyChanged(row: MaterialRow, vendorId: string): void {
    if (!row.isManualAmount) row.isManualAmount = {};
    row.isManualAmount[vendorId] = true;
    this.cdr.markForCheck();
  }

  getSubTotal(vendorId: string): number {
    return this.materials.reduce((sum, m) => {
      const amt = m.amounts[vendorId];
      return sum + (amt ? Number(amt) : 0);
    }, 0);
  }

  formatSubTotal(vendorId: string): string {
    const total = this.getSubTotal(vendorId);
    if (total === 0) return '-';
    return total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // Load Saved Comparison History from DB and LocalStorage
  loadHistory(): void {
    try {
      const raw = localStorage.getItem(this.historyStorageKey);
      if (raw) {
        this.savedComparisons = JSON.parse(raw);
        this.cdr.markForCheck();
      }
    } catch (e) {}

    this.http.get<{ success: boolean; data: any[] }>(this.apiUrl).subscribe({
      next: (res) => {
        if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
          this.savedComparisons = res.data;
          try {
            localStorage.setItem(this.historyStorageKey, JSON.stringify(res.data));
          } catch (e) {}
          this.cdr.markForCheck();
        }
      },
      error: () => {}
    });
  }

  saveToLocalHistory(payload: any): void {
    try {
      let list = [...this.savedComparisons];
      const existingIdx = payload.id !== undefined && payload.id !== null
        ? list.findIndex(c => String(c.id) === String(payload.id))
        : -1;

      const record = {
        ...payload,
        id: payload.id || ('local_' + Date.now()),
        updatedAt: new Date().toISOString(),
        createdAt: payload.createdAt || new Date().toISOString()
      };

      if (existingIdx >= 0) {
        list[existingIdx] = record;
      } else {
        list.unshift(record);
      }

      this.savedComparisons = list;
      localStorage.setItem(this.historyStorageKey, JSON.stringify(list));
      this.cdr.markForCheck();
    } catch (e) {
      console.error('Error saving local history:', e);
    }
  }

  // Save to DB and LocalStorage History
  saveComparison(): void {
    this.saving = true;
    const l1Info = this.getItemL1Vendor({ vendors: this.vendors, materials: this.materials });

    const payload: any = {
      projectName: this.projectName,
      comparisonDate: this.comparisonDate,
      vendors: this.vendors,
      materials: this.materials,
      terms: this.terms,
      clientPayments: this.clientPayments,
      preparedBy: this.preparedBy,
      approvedBy: this.approvedBy,
      commentsDescription: this.commentsDescription,
      status: 'Saved',
      lowestVendorName: l1Info?.vendor?.name || '',
      lowestVendorAmount: l1Info?.amount || 0,
      savedAt: new Date().toISOString()
    };

    if (this.currentComparisonId) {
      payload.id = this.currentComparisonId;
    }

    // Ensure vendor contacts sync to Vendor Ledger
    this.vendors.forEach(v => {
      if (v.name && v.contact) {
        this.syncContactToVendorLedger(v);
      }
    });

    // 1. Immediately cache in current draft & history list
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(payload));
    } catch (e) {}
    this.saveToLocalHistory(payload);

    // 2. Persist to Backend API
    const isNumericId = this.currentComparisonId && (typeof this.currentComparisonId === 'number' || /^\d+$/.test(String(this.currentComparisonId)));
    const req$ = isNumericId
      ? this.http.put(`${this.apiUrl}/${this.currentComparisonId}`, payload)
      : this.http.post(this.apiUrl, payload);

    req$.subscribe({
      next: (res: any) => {
        this.saving = false;
        if (res?.data?.id) {
          this.currentComparisonId = res.data.id;
        }
        this.flashSaved();
        this.loadHistory();
      },
      error: () => {
        this.saving = false;
        this.flashSaved();
      }
    });
  }

  loadComparisonIntoMatrix(item: any): void {
    this.currentComparisonId = item.id;
    this.projectName = item.projectName || 'Residential Sites';
    this.selectedProjectConfig = this.projectConfigOptions.includes(this.projectName) ? this.projectName : 'Others';
    if (this.selectedProjectConfig === 'Others') {
      this.customProjectName = this.projectName;
    } else {
      this.customProjectName = '';
    }

    if (item.comparisonDate) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(item.comparisonDate)) {
        const [y, m, d] = item.comparisonDate.split('-');
        this.comparisonDate = `${d}/${m}/${y}`;
      } else {
        this.comparisonDate = item.comparisonDate;
      }
    }

    this.vendors = item.vendors && item.vendors.length > 0
      ? JSON.parse(JSON.stringify(item.vendors))
      : [
          { id: 'v1', name: '', contact: '', rank: 'L1' },
          { id: 'v2', name: '', contact: '', rank: 'L2' },
          { id: 'v3', name: '', contact: '', rank: 'L3' }
        ];

    // Synchronize contacts and payment terms from Vendor Ledger
    this.syncAllVendorsFromLedger();

    this.materials = item.materials && item.materials.length > 0
      ? JSON.parse(JSON.stringify(item.materials))
      : [this.createEmptyMaterialRow(1)];

    this.terms = item.terms && item.terms.length > 0
      ? JSON.parse(JSON.stringify(item.terms))
      : [];

    this.clientPayments = item.clientPayments
      ? JSON.parse(JSON.stringify(item.clientPayments))
      : [];

    this.preparedBy = item.preparedBy || 'DINESH KUMAR';
    this.approvedBy = item.approvedBy || 'K KARTHIKEYAN';
    this.commentsDescription = item.commentsDescription || '';

    this.loadAllLinkedClientsExpenses();
    this.activeTab = 'matrix';
    this.loadedQuoteNotice = `Quote #${item.id} (${this.projectName}) loaded into matrix`;
    this.cdr.markForCheck();
  }

  createNewComparison(): void {
    this.currentComparisonId = null;
    this.loadedQuoteNotice = null;
    this.resetToEmptyComparison();
    this.activeTab = 'matrix';
    this.cdr.markForCheck();
  }

  deleteComparison(id: number | string, event?: Event): void {
    if (event) event.stopPropagation();
    if (!confirm(`Are you sure you want to delete quote #${id} from history?`)) {
      return;
    }

    this.savedComparisons = this.savedComparisons.filter(c => String(c.id) !== String(id));
    try {
      localStorage.setItem(this.historyStorageKey, JSON.stringify(this.savedComparisons));
    } catch (e) {}

    if (typeof id === 'number' || (typeof id === 'string' && /^\d+$/.test(id))) {
      this.http.delete(`${this.apiUrl}/${id}`).subscribe({
        next: () => this.loadHistory(),
        error: () => {}
      });
    }

    if (String(this.currentComparisonId) === String(id)) {
      this.currentComparisonId = null;
      this.loadedQuoteNotice = null;
    }
    this.cdr.markForCheck();
  }

  exportHistoryItemToPdf(item: any): void {
    this.loadComparisonIntoMatrix(item);
    setTimeout(() => {
      this.exportToPdf();
    }, 250);
  }

  exportHistoryItemToExcel(item: any): void {
    this.loadComparisonIntoMatrix(item);
    setTimeout(() => {
      this.exportToExcel();
    }, 250);
  }

  get filteredHistory(): any[] {
    const q = (this.historySearchQuery || '').trim().toLowerCase();
    if (!q) return this.savedComparisons;
    return this.savedComparisons.filter(item => {
      const pName = (item.projectName || '').toLowerCase();
      const dStr = (item.comparisonDate || '').toLowerCase();
      const idStr = String(item.id || '').toLowerCase();
      const vendorsStr = (item.vendors || []).map((v: any) => v.name || '').join(' ').toLowerCase();
      const materialsStr = (item.materials || []).map((m: any) => m.name || '').join(' ').toLowerCase();
      return pName.includes(q) || dStr.includes(q) || idStr.includes(q) || vendorsStr.includes(q) || materialsStr.includes(q);
    });
  }

  getItemSubTotal(item: any, vendorId: string): number {
    if (!item?.materials || !Array.isArray(item.materials)) return 0;
    return item.materials.reduce((sum: number, m: any) => {
      const amt = m.amounts?.[vendorId] !== null && m.amounts?.[vendorId] !== undefined
        ? Number(m.amounts[vendorId])
        : ((Number(m.rates?.[vendorId]) || 0) * (Number(m.qty) || 0));
      return sum + (isNaN(amt) ? 0 : amt);
    }, 0);
  }

  getItemL1Vendor(item: any): { vendor: any; amount: number } | null {
    if (!item?.vendors || item.vendors.length === 0) return null;
    const rankedL1 = item.vendors.find((v: any) => v.rank === 'L1' && v.name);
    if (rankedL1) {
      return { vendor: rankedL1, amount: this.getItemSubTotal(item, rankedL1.id) };
    }
    let lowest: { vendor: any; amount: number } | null = null;
    item.vendors.forEach((v: any) => {
      if (!v.name) return;
      const tot = this.getItemSubTotal(item, v.id);
      if (tot > 0 && (!lowest || tot < lowest.amount)) {
        lowest = { vendor: v, amount: tot };
      }
    });
    return lowest || (item.vendors[0] ? { vendor: item.vendors[0], amount: this.getItemSubTotal(item, item.vendors[0].id) } : null);
  }

  getClientPaymentsTotal(item: any): number {
    if (!item?.clientPayments || !Array.isArray(item.clientPayments)) return 0;
    return item.clientPayments.reduce((sum: number, cp: any) => sum + (Number(cp.paidForMaterial) || 0), 0);
  }

  private flashSaved(): void {
    this.savedNotice = true;
    this.cdr.markForCheck();
    setTimeout(() => {
      this.savedNotice = false;
      this.cdr.markForCheck();
    }, 2500);
  }

  // Export to Excel (.xlsx)
  exportToExcel(): void {
    const wb = XLSX.utils.book_new();

    // Build headers
    const headerRow1 = ['S.No.', 'Name of Material', 'Unit', 'Qty'];
    const headerRow2 = ['', '', '', ''];
    const headerRow3 = ['', '', '', ''];
    const headerRow4 = ['', '', '', ''];

    this.vendors.forEach(v => {
      headerRow1.push(v.name || 'Vendor', '');
      headerRow2.push(v.contact || '', '');
      headerRow3.push(v.rank || '', '');
      headerRow4.push('Rate', 'Amount');
    });

    const rowsData: any[] = [
      [`Project : ${this.projectName}`, '', '', `Date : ${this.comparisonDate}`],
      [],
      headerRow1,
      headerRow2,
      headerRow3,
      headerRow4
    ];

    // Materials
    this.materials.forEach(m => {
      const r = [m.sNo, m.name, m.unit, m.qty];
      this.vendors.forEach(v => {
        r.push(m.rates[v.id] ?? '-', m.amounts[v.id] ?? '-');
      });
      rowsData.push(r);
    });

    // Sub Total
    const subTotalRow = ['', 'Sub Total', '', ''];
    this.vendors.forEach(v => {
      subTotalRow.push('', String(this.getSubTotal(v.id) || '-'));
    });
    rowsData.push(subTotalRow);

    // Client Payments
    if (this.clientPayments.length > 0) {
      rowsData.push([]);
      rowsData.push(['Client Payments (Receipts for Material)', '', '', '']);
      this.clientPayments.forEach((cp, idx) => {
        const cpRow = [
          `CP${idx + 1}`,
          `${cp.clientName} (${cp.siteId})`,
          `Bulk: Rs. ${cp.bulkAmount.toLocaleString('en-IN')}`,
          '',
          '',
          `Paid: Rs. ${cp.paidForMaterial.toLocaleString('en-IN')}`
        ];
        rowsData.push(cpRow);
      });
      rowsData.push([
        '',
        'Total Client Payments for Material',
        `Bulk: Rs. ${this.totalClientBulkAmount.toLocaleString('en-IN')}`,
        '',
        '',
        `Total Paid: Rs. ${this.totalClientPaidForMaterial.toLocaleString('en-IN')}`
      ]);

      // Previous Client Expenses Breakdown & Balance
      if (this.activeExpenseSummary.totalExpenses > 0) {
        const exp = this.activeExpenseSummary;
        const clientLabel = this.activeSelectedClient && this.selectedClientExpenseKey !== 'ALL'
          ? `${this.activeSelectedClient.clientName} (${this.activeSelectedClient.siteId})`
          : `All ${this.clientPayments.length} Clients Combined`;

        rowsData.push([]);
        rowsData.push([`Previous Expenses Occurred for Client [${clientLabel}]`, '', '', '']);
        if (exp.poAmount > 0) {
          rowsData.push(['PO', `Purchase Orders (P.O) [${exp.poCount} POs]`, '', '', '', `Rs. ${exp.poAmount.toLocaleString('en-IN')}`]);
        }
        if (exp.woAmount > 0) {
          rowsData.push(['WO', `Work Orders (W.O) [${exp.woCount} WOs]`, '', '', '', `Rs. ${exp.woAmount.toLocaleString('en-IN')}`]);
        }
        if (exp.pettyCashAmount > 0) {
          rowsData.push(['PC', `Petty Cash Expenses [${exp.pettyCashCount} Vouchers]`, '', '', '', `Rs. ${exp.pettyCashAmount.toLocaleString('en-IN')}`]);
        }
        if (exp.otherAmount > 0) {
          rowsData.push(['OTH', `Other Site Expenses [${exp.otherCount} Vouchers]`, '', '', '', `Rs. ${exp.otherAmount.toLocaleString('en-IN')}`]);
        }
        rowsData.push(['', 'Total Previous Expenses (PO + WO + Petty Cash)', '', '', '', `Rs. ${exp.totalExpenses.toLocaleString('en-IN')}`]);

        const clientPaymentAmt = this.currentClientPaymentAmount;
        const balance = this.clientExpenseBalance;
        rowsData.push([
          '',
          'Materials to be purchased',
          `Payment: Rs. ${clientPaymentAmt.toLocaleString('en-IN')} - Exp: Rs. ${exp.totalExpenses.toLocaleString('en-IN')}`,
          '',
          '',
          `${balance >= 0 ? 'Rs. ' : '-Rs. '}${Math.abs(balance).toLocaleString('en-IN')}`
        ]);

        if (balance < 0) {
          rowsData.push([
            '',
            'Recoverable Amount from Client (Expenses exceed payment)',
            'EXCEEDED ADVANCE',
            '',
            '',
            `Rs. ${Math.abs(balance).toLocaleString('en-IN')}`
          ]);
        }
      }
      rowsData.push([]);
    }

    // Terms
    this.terms.forEach(t => {
      const r = [t.sNo, t.termName, '', ''];
      this.vendors.forEach(v => {
        r.push(t.values[v.id] || '-', '');
      });
      rowsData.push(r);
    });

    if (this.commentsDescription && this.commentsDescription.trim()) {
      rowsData.push([]);
      rowsData.push(['Description / Comments :', '', '', '']);
      rowsData.push([this.commentsDescription.trim(), '', '', '']);
    }

    rowsData.push([]);
    rowsData.push([`Prepared By : ${this.preparedBy}`, '', '', '', `APPROVED BY : ${this.approvedBy}`]);

    const ws = XLSX.utils.aoa_to_sheet(rowsData);
    XLSX.utils.book_append_sheet(wb, ws, 'Cost_Comparison');
    XLSX.writeFile(wb, `Cost_Comparison_${this.projectName.replace(/\s+/g, '_')}_${this.comparisonDate.split('/').join('-')}.xlsx`);
  }

  // Extract to PDF (Exact visual match to Screenshot 4)
  exportToPdf(): void {
    // Landscape A4 or Portrait based on number of vendor columns
    const orientation = this.vendors.length > 2 ? 'landscape' : 'portrait';
    const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
    const pageW = orientation === 'landscape' ? 297 : 210;
    const pageH = orientation === 'landscape' ? 210 : 297;
    const margin = 10;
    const contentW = pageW - margin * 2;

    // 1. Top Custom Letterhead Header Banner (Matching Cost Comparison Screenshot exactly)
    let y = margin;

    // Logo Emblem on left
    try {
      doc.addImage(SATHLOKHAR_LOGO_ICON_BASE64, 'PNG', margin, y, 14, 14);
    } catch (e) {}

    // Left Company Title next to logo
    const leftTextX = margin + 16.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(140, 29, 36); // Sathlokhar Maroon/Red (#8c1d24)
    doc.text('SATHLOKHAR', leftTextX, y + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105); // Slate gray (#475569)
    doc.text('SYNERGYS E&C GLOBAL LIMITED', leftTextX, y + 8.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139); // Muted gray (#64748b)
    doc.text('Enduring Relationships • EPC & Infra Turnkey Contractors', leftTextX, y + 12.5);

    // Right Company Title & Material Cost Comparison Badge
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42); // Black / dark slate
    doc.text('SATHLOKHAR SYNERGYS E & C GLOBAL LIMITED', pageW - margin, y + 4.5, { align: 'right' });

    // Red Pill Badge for "MATERIAL COST COMPARISON SHEET"
    const badgeW = 66;
    const badgeH = 5.6;
    const badgeX = pageW - margin - badgeW;
    const badgeY = y + 7.5;
    doc.setFillColor(201, 42, 42); // Red #c92a2a
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2.8, 2.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    doc.text('MATERIAL COST COMPARISON SHEET', badgeX + (badgeW / 2), badgeY + 4, { align: 'center' });

    y += 17.5;

    // 2. Project & Date Meta Line Box (Matching Screenshot with bordered input containers)
    const metaBoxH = 8.5;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.35);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, y, contentW, metaBoxH, 1.2, 1.2, 'FD');

    // Left: Project Label & Inner Input Box
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(0, 0, 0);
    doc.text('Project :', margin + 3, y + 5.5);

    const projInputX = margin + 17;
    const projInputW = contentW * 0.62;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);
    doc.roundedRect(projInputX, y + 1.2, projInputW, 6.1, 1, 1, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(this.projectName || 'Commercial Sites', projInputX + 2.5, y + 5.2);

    // Right: Date Label & Inner Input Box
    const dateInputW = 28;
    const dateInputX = pageW - margin - dateInputW - 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(0, 0, 0);
    doc.text('Date :', dateInputX - 11, y + 5.5);

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);
    doc.roundedRect(dateInputX, y + 1.2, dateInputW, 6.1, 1, 1, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(this.comparisonDate || '', dateInputX + (dateInputW / 2), y + 5.2, { align: 'center' });

    y += metaBoxH + 2;

    // Prepare Table Headers
    const headRow1: any[] = [
      { content: 'S.No.', rowSpan: 4, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Name of Material', rowSpan: 4, styles: { halign: 'left', valign: 'middle' } },
      { content: 'Unit', rowSpan: 4, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Qty', rowSpan: 4, styles: { halign: 'center', valign: 'middle' } }
    ];
    this.vendors.forEach(v => {
      headRow1.push({ content: v.name || 'Vendor', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold' } });
    });

    const headRow2: any[] = [];
    this.vendors.forEach(v => {
      headRow2.push({ content: v.contact || '-', colSpan: 2, styles: { halign: 'center', fontSize: 6.8 } });
    });

    const headRow3: any[] = [];
    this.vendors.forEach(v => {
      headRow3.push({ content: v.rank || '-', colSpan: 2, styles: { halign: 'center', fontStyle: 'bold', fontSize: 7.2 } });
    });

    const headRow4: any[] = [];
    this.vendors.forEach(() => {
      headRow4.push({ content: 'Rate', styles: { halign: 'center', fontSize: 6.8 } });
      headRow4.push({ content: 'Amount', styles: { halign: 'center', fontSize: 6.8 } });
    });

    // Body rows
    const bodyRows: any[] = [];
    this.materials.forEach(m => {
      const row: any[] = [
        { content: m.sNo, styles: { halign: 'center' } },
        { content: m.name, styles: { halign: 'left' } },
        { content: m.unit, styles: { halign: 'center' } },
        { content: m.qty, styles: { halign: 'center' } }
      ];
      this.vendors.forEach(v => {
        const rate = m.rates[v.id];
        const amt = m.amounts[v.id];
        row.push({ content: rate ? (Number(rate) || 0).toFixed(2) : '-', styles: { halign: 'right' } });
        row.push({ content: amt ? (Number(amt) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-', styles: { halign: 'right' } });
      });
      bodyRows.push(row);
    });

    // Sub Total row
    const subTotalRow: any[] = [
      { content: 'Sub Total', colSpan: 4, styles: { fontStyle: 'bold' } }
    ];
    this.vendors.forEach(v => {
      const tot = this.getSubTotal(v.id);
      subTotalRow.push({ content: '', styles: { halign: 'center' } });
      subTotalRow.push({ content: tot ? tot.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-', styles: { halign: 'right', fontStyle: 'bold' } });
    });
    bodyRows.push(subTotalRow);

    // Client Payments in PDF
    if (this.clientPayments.length > 0) {
      bodyRows.push([
        { content: 'Client Payments (Receipts for Material)', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [239, 246, 255], textColor: [30, 64, 175] } },
        ...this.vendors.map((_, idx) => ({
          content: idx === 0 ? 'Material Payment' : '-',
          colSpan: 2,
          styles: { halign: 'center', fontStyle: 'bold', fillColor: [239, 246, 255] }
        }))
      ]);

      this.clientPayments.forEach((cp, idx) => {
        const cpRow: any[] = [
          { content: `CP${idx + 1}`, styles: { halign: 'center' } },
          { content: `${cp.clientName} (${cp.siteId})`, colSpan: 2, styles: { halign: 'left' } },
          { content: `Bulk: ${cp.bulkAmount.toLocaleString('en-IN')}`, styles: { halign: 'center', fontSize: 6.5 } }
        ];
        this.vendors.forEach((_, vIdx) => {
          if (vIdx === 0) {
            cpRow.push({ content: '', styles: { halign: 'center' } });
            cpRow.push({ content: cp.paidForMaterial.toLocaleString('en-IN', { minimumFractionDigits: 2 }), styles: { halign: 'right', fontStyle: 'bold', textColor: [22, 101, 52] } });
          } else {
            cpRow.push({ content: '-', colSpan: 2, styles: { halign: 'center', textColor: [150, 150, 150] } });
          }
        });
        bodyRows.push(cpRow);
      });

      bodyRows.push([
        { content: 'Total Client Payments for Material', colSpan: 3, styles: { halign: 'right', fontStyle: 'bold', textColor: [22, 101, 52] } },
        { content: `Bulk: ${this.totalClientBulkAmount.toLocaleString('en-IN')}`, styles: { halign: 'center', fontStyle: 'bold', fontSize: 6.5 } },
        ...this.vendors.map((_, idx) => ({
          content: idx === 0 ? this.totalClientPaidForMaterial.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
          colSpan: 2,
          styles: { halign: idx === 0 ? 'right' : 'center', fontStyle: 'bold', textColor: [22, 101, 52], fillColor: [240, 253, 244] }
        }))
      ]);

      // Previous Client Expenses Breakdown & Balance
      if (this.activeExpenseSummary.totalExpenses > 0) {
        const exp = this.activeExpenseSummary;
        const clientLabel = this.activeSelectedClient && this.selectedClientExpenseKey !== 'ALL'
          ? `${this.activeSelectedClient.clientName} (${this.activeSelectedClient.siteId})`
          : `All ${this.clientPayments.length} Clients Combined`;

        bodyRows.push([
          {
            content: `Previous Expenses for Client [${clientLabel}]`,
            colSpan: 4,
            styles: { fontStyle: 'bold', fillColor: [254, 252, 232], textColor: [133, 77, 14] }
          },
          ...this.vendors.map((_, idx) => ({
            content: idx === 0 ? 'Expense Amount' : '-',
            colSpan: 2,
            styles: { halign: 'center', fontStyle: 'bold', fillColor: [254, 252, 232], textColor: [133, 77, 14] }
          }))
        ]);

        if (exp.poAmount > 0) {
          bodyRows.push([
            { content: 'PO', styles: { halign: 'center', fontSize: 6.5 } },
            { content: `Purchase Orders (P.O) [${exp.poCount} POs]`, colSpan: 3, styles: { halign: 'left' } },
            ...this.vendors.map((_, idx) => ({
              content: idx === 0 ? exp.poAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
              colSpan: 2,
              styles: { halign: idx === 0 ? 'right' : 'center', fontStyle: 'normal' }
            }))
          ]);
        }

        if (exp.woAmount > 0) {
          bodyRows.push([
            { content: 'WO', styles: { halign: 'center', fontSize: 6.5 } },
            { content: `Work Orders (W.O) [${exp.woCount} WOs]`, colSpan: 3, styles: { halign: 'left' } },
            ...this.vendors.map((_, idx) => ({
              content: idx === 0 ? exp.woAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
              colSpan: 2,
              styles: { halign: idx === 0 ? 'right' : 'center', fontStyle: 'normal' }
            }))
          ]);
        }

        if (exp.pettyCashAmount > 0) {
          bodyRows.push([
            { content: 'PC', styles: { halign: 'center', fontSize: 6.5 } },
            { content: `Petty Cash Expenses [${exp.pettyCashCount} Vouchers]`, colSpan: 3, styles: { halign: 'left' } },
            ...this.vendors.map((_, idx) => ({
              content: idx === 0 ? exp.pettyCashAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
              colSpan: 2,
              styles: { halign: idx === 0 ? 'right' : 'center', fontStyle: 'normal' }
            }))
          ]);
        }

        if (exp.otherAmount > 0) {
          bodyRows.push([
            { content: 'OTH', styles: { halign: 'center', fontSize: 6.5 } },
            { content: `Other Site Expenses [${exp.otherCount} Vouchers]`, colSpan: 3, styles: { halign: 'left' } },
            ...this.vendors.map((_, idx) => ({
              content: idx === 0 ? exp.otherAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
              colSpan: 2,
              styles: { halign: idx === 0 ? 'right' : 'center', fontStyle: 'normal' }
            }))
          ]);
        }

        bodyRows.push([
          { content: 'Total Previous Expenses (PO + WO + Petty Cash)', colSpan: 3, styles: { halign: 'right', fontStyle: 'bold', textColor: [153, 27, 27] } },
          { content: `${exp.totalCount} Vouchers`, styles: { halign: 'center', fontSize: 6.5 } },
          ...this.vendors.map((_, idx) => ({
            content: idx === 0 ? exp.totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
            colSpan: 2,
            styles: { halign: idx === 0 ? 'right' : 'center', fontStyle: 'bold', textColor: [153, 27, 27], fillColor: [254, 242, 242] }
          }))
        ]);

        const clientPaymentAmt = this.currentClientPaymentAmount;
        const balance = this.clientExpenseBalance;

        bodyRows.push([
          {
            content: 'Materials to be purchased',
            colSpan: 3,
            styles: { halign: 'right', fontStyle: 'bold', textColor: balance >= 0 ? [22, 101, 52] : [185, 28, 28] }
          },
          {
            content: `(Payment: ${clientPaymentAmt.toLocaleString('en-IN')} - Exp: ${exp.totalExpenses.toLocaleString('en-IN')})`,
            styles: { halign: 'center', fontSize: 6.2, textColor: [100, 116, 139] }
          },
          ...this.vendors.map((_, idx) => ({
            content: idx === 0 ? (balance >= 0 ? balance.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : `-${Math.abs(balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`) : '-',
            colSpan: 2,
            styles: {
              halign: idx === 0 ? 'right' : 'center',
              fontStyle: 'bold',
              textColor: balance >= 0 ? [22, 101, 52] : [185, 28, 28],
              fillColor: balance >= 0 ? [240, 253, 244] : [254, 242, 242]
            }
          }))
        ]);

        if (balance < 0) {
          bodyRows.push([
            {
              content: 'Recoverable Amount from Client',
              colSpan: 4,
              styles: { halign: 'right', fontStyle: 'bold', textColor: [255, 255, 255], fillColor: [220, 38, 38] }
            },
            ...this.vendors.map((_, idx) => ({
              content: idx === 0 ? Math.abs(balance).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-',
              colSpan: 2,
              styles: { halign: idx === 0 ? 'right' : 'center', fontStyle: 'bold', textColor: [255, 255, 255], fillColor: [220, 38, 38] }
            }))
          ]);
        }
      }
    }

    // Terms rows
    this.terms.forEach(t => {
      const r: any[] = [
        { content: t.sNo, styles: { halign: 'center' } },
        { content: t.termName, colSpan: 3, styles: { halign: 'left' } }
      ];
      this.vendors.forEach(v => {
        r.push({ content: t.values[v.id] || '-', colSpan: 2, styles: { halign: 'center' } });
      });
      bodyRows.push(r);
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, top: 12, bottom: 12 },
      tableWidth: contentW,
      theme: 'grid',
      styles: { fontSize: 7.2, cellPadding: 1.5, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.25, valign: 'middle' },
      headStyles: { fillColor: [248, 250, 252], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center' },
      head: [headRow1, headRow2, headRow3, headRow4],
      body: bodyRows,
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.row.index === this.materials.length) {
          hookData.cell.styles.fillColor = [241, 245, 249];
          hookData.cell.styles.fontStyle = 'bold';
        }
      }
    });

    let finalY = (doc as any).lastAutoTable.finalY + 5;

    // Description / Comments Box in PDF if present
    if (this.commentsDescription && this.commentsDescription.trim()) {
      if (finalY + 22 > pageH - margin - 15) {
        doc.addPage();
        finalY = margin + 8;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(140, 29, 36);
      doc.text('Description / Comments :', margin + 2, finalY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);
      const splitComments = doc.splitTextToSize(this.commentsDescription.trim(), contentW - 4);
      doc.text(splitComments, margin + 2, finalY + 4);
      finalY += 6 + (splitComments.length * 3.2);
    }

    // Signatures Line
    if (finalY + 15 > pageH - margin) {
      doc.addPage();
      finalY = margin + 10;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(0, 0, 0);
    doc.text(`Prepared By  ${this.preparedBy}`, margin + 2, finalY + 4);
    doc.text(`APPROVED BY  ${this.approvedBy}`, pageW - margin - 2, finalY + 4, { align: 'right' });

    doc.save(`Cost_Comparison_${this.projectName.replace(/\s+/g, '_')}_${this.comparisonDate.split('/').join('-')}.pdf`);
  }
}
