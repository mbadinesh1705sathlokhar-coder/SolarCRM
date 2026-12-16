import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { VendorLedgerService } from '../../../services/vendor-ledger.service';
import { ProjectService } from '../../../services/project.service';
import { OfficeVendor } from '../../../services/office.service';
import { ClientPayment } from '../../../models/project.model';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { SATHLOKHAR_HEADER_BASE64, SATHLOKHAR_FOOTER_BASE64 } from '../../shared/po-wo-letterhead-modal/sathlokhar-letterhead-defaults';

export interface SelectedClientItem {
  id: string;
  clientName: string;
  siteId: string;
  paymentAmount: number;
}

export interface VendorPaymentRow {
  id: string;
  date: string;
  vendorId?: number;
  vendorName: string;
  selectedClients: SelectedClientItem[];
  clientPaymentsAmount: number;
  amountToBePaid: number;
  isManuallyOverridden?: boolean;
  remarks?: string;
}

export interface PendingPoWoDetail {
  key: string;
  date: string;
  poWoNo: string;
  invoiceNo: string;
  amount: number;
  dueDate: string;
  isOverdue: boolean;
  sourceLabel?: string;
  isPaid?: boolean;
  paidDate?: string | null;
  partialPaidAmount?: number;
}

export interface VendorPaymentModalRow {
  id?: number;
  localId: string;
  date: string;
  amount: number;
  urnNumber: string;
  isNew?: boolean;
  isModified?: boolean;
}

export interface PaymentPendingRow {
  id?: number;
  localId: string;
  vendorId?: number | null;
  vendorName: string;
  paymentAmount: number;
  isPaid: boolean;
  paidDate?: string | null;
  remarks?: string;
  paidPoWoMap?: Record<string, { isPaid: boolean; paidDate: string | null; amount?: number }>;
  expanded?: boolean;
  loadingPoWos?: boolean;
  poWos?: PendingPoWoDetail[];
  vendorPayments?: VendorPaymentModalRow[];
  totalLedgerPaid?: number;
  visiblePoWoCount?: number;
  vendorCreditDays?: string;
  vendorDueToPay?: number;
}

@Component({
  selector: 'app-vendor-payment',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="vendor-payment-page p-3 p-md-4">
      <!-- Top Title & Right-Aligned Tab Switcher -->
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-2">
        <div>
          <div class="d-flex align-items-center gap-2">
            <span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1 rounded-2 fw-bold" style="font-size: 0.75rem;">
              BILLING &bull; {{ activeTab === 'request' ? 'VENDOR PAYMENT REQUEST' : 'PAYMENT PENDING LIST' }}
            </span>
            <span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 rounded-2" *ngIf="savedNotice">
              <i class="bi bi-check2-circle"></i> Saved
            </span>
          </div>
          <h4 class="fw-bold text-dark mt-1 mb-0 d-flex align-items-center gap-2">
            <i class="bi" [ngClass]="activeTab === 'request' ? 'bi-cash-stack text-danger' : 'bi-hourglass-split text-warning-emphasis'"></i>
            {{ activeTab === 'request' ? 'Vendor Payment Request' : 'Payment Pending List' }}
          </h4>
          <p class="text-muted small mb-0">
            {{ activeTab === 'request' ? 'Request payments for the Accounts Department linked to Vendor Ledger.' : 'Track pending vendor payments, view PO/WO details & due dates, and mark payments as made.' }}
          </p>
        </div>

        <!-- Top-Right Pill Tab Switcher -->
        <div class="nav-tabs-wrapper vp-top-tabs ms-auto align-self-start">
          <button type="button"
                  class="tab-pill-btn vp-top-tab-btn"
                  [class.active]="activeTab === 'request'"
                  (click)="activeTab = 'request'">
            <i class="bi bi-cash-stack me-1.5 text-danger"></i> Vendor Payment Request
          </button>
          <button type="button"
                  class="tab-pill-btn vp-top-tab-btn"
                  [class.active]="activeTab === 'pending'"
                  (click)="switchToPendingTab()">
            <i class="bi bi-hourglass-split me-1.5 text-warning-emphasis"></i> Payment Pending List
            <span class="badge rounded-pill ms-1.5 font-mono"
                  [ngClass]="unpaidPendingCount > 0 ? 'bg-warning text-dark' : 'bg-success-subtle text-success'"
                  style="font-size: 0.75rem; padding: 3px 7px;">
              {{ unpaidPendingCount }}
            </span>
          </button>
        </div>
      </div>

      <!-- Action Buttons Bar -->
      <div class="d-flex flex-wrap justify-content-end align-items-center gap-2 mb-3">
        <!-- Request Tab Actions -->
        <ng-container *ngIf="activeTab === 'request'">
          <button type="button" class="btn btn-sm btn-outline-danger shadow-xs d-flex align-items-center gap-1.5 fw-semibold" (click)="addRow()">
            <i class="bi bi-plus-circle-fill"></i> Add Vendor Payment Row
          </button>
          <button type="button" class="btn btn-sm btn-outline-success shadow-xs d-flex align-items-center gap-1.5 fw-semibold" (click)="exportToExcel()">
            <i class="bi bi-file-earmark-excel-fill text-success"></i> Export Excel
          </button>
          <button type="button" class="btn btn-sm btn-danger shadow-sm d-flex align-items-center gap-1.5 fw-bold" (click)="exportToPdf()">
            <i class="bi bi-file-earmark-pdf-fill"></i> Extract to PDF (Letterhead)
          </button>
          <button type="button" class="btn btn-sm btn-primary shadow-sm d-flex align-items-center gap-1.5 fw-bold" (click)="saveQuote()" [disabled]="saving">
            <i class="bi bi-cloud-arrow-up-fill"></i> {{ saving ? 'Saving...' : 'Save Request' }}
          </button>
        </ng-container>

        <!-- Pending Tab Actions -->
        <ng-container *ngIf="activeTab === 'pending'">
          <button type="button" class="btn btn-sm btn-outline-success shadow-xs d-flex align-items-center gap-1.5 fw-semibold" (click)="exportPendingToExcel()">
            <i class="bi bi-file-earmark-excel-fill text-success"></i> Export Excel
          </button>
          <button type="button" class="btn btn-sm btn-danger shadow-sm d-flex align-items-center gap-1.5 fw-bold" (click)="exportPendingToPdf()">
            <i class="bi bi-file-earmark-pdf-fill"></i> Export PDF
          </button>
        </ng-container>
      </div>

      <!-- ============================================================= -->
      <!-- TAB 1: VENDOR PAYMENT REQUEST (Existing View)                 -->
      <!-- ============================================================= -->
      <ng-container *ngIf="activeTab === 'request'">

      <!-- Info KPI Banner -->
      <div class="row g-3 mb-4">
        <div class="col-sm-6 col-md-4">
          <div class="kpi-card p-3 rounded-3 bg-white border shadow-xs d-flex align-items-center gap-3">
            <div class="kpi-icon-box bg-primary-subtle text-primary rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
              <i class="bi bi-shop fs-5"></i>
            </div>
            <div>
              <div class="text-muted small fw-semibold">Requested Vendors</div>
              <h5 class="fw-bold mb-0 text-dark">{{ rows.length }}</h5>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-md-4">
          <div class="kpi-card p-3 rounded-3 bg-white border shadow-xs d-flex align-items-center gap-3">
            <div class="kpi-icon-box bg-info-subtle text-info rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
              <i class="bi bi-truck fs-5"></i>
            </div>
            <div>
              <div class="text-muted small fw-semibold">Vendor Directory</div>
              <h5 class="fw-bold mb-0 text-dark">{{ vendorList.length }} Vendors</h5>
            </div>
          </div>
        </div>
        <div class="col-12 col-md-4">
          <div class="kpi-card p-3 rounded-3 bg-danger-subtle border border-danger-subtle shadow-xs d-flex align-items-center gap-3">
            <div class="kpi-icon-box bg-danger text-white rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
              <i class="bi bi-cash-stack fs-5"></i>
            </div>
            <div>
              <div class="text-danger-emphasis small fw-bold text-uppercase">Total Amount to be Paid</div>
              <h4 class="fw-bolder mb-0 text-danger">₹ {{ grandTotalAmountToBePaid | number:'1.2-2' }}</h4>
            </div>
          </div>
        </div>
      </div>

      <!-- Controls & Filter Bar -->
      <div class="card border-0 shadow-xs rounded-3 mb-3 bg-white">
        <div class="card-body p-2.5 d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div class="d-flex flex-wrap align-items-center gap-2">
            <div class="search-box position-relative" style="min-width: 260px;">
              <i class="bi bi-search position-absolute top-50 start-0 translate-middle-y ms-2.5 text-muted small"></i>
              <input type="text"
                     class="form-control form-control-sm ps-4"
                     placeholder="Search vendor or remarks..."
                     [(ngModel)]="searchQuery">
            </div>
            <div class="d-flex align-items-center gap-1.5 text-muted small">
              <span class="fw-semibold">Request Date:</span>
              <input type="date" class="form-control form-control-sm font-mono" [(ngModel)]="quoteCommonDate" (change)="applyDateToAllRows()">
            </div>
          </div>

          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-light border text-muted shadow-none" (click)="resetSampleRows()" title="Reset to Empty Row">
              <i class="bi bi-arrow-counterclockwise"></i> Reset / Empty
            </button>
            <button type="button" class="btn btn-sm btn-outline-danger shadow-none" (click)="clearAllRows()" title="Remove All Rows">
              <i class="bi bi-trash"></i> Clear All
            </button>
          </div>
        </div>
      </div>

      <!-- Main Vendor Payment Request Table -->
      <div class="card border-0 shadow-sm rounded-4 overflow-hidden bg-white mb-4">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0 vp-table">
            <thead class="table-dark text-white">
              <tr style="font-size: 0.82rem;">
                <th style="width: 45px;" class="text-center">#</th>
                <th style="width: 140px;">Date</th>
                <th style="min-width: 260px;">Vendor Name (Vendor Ledger)</th>
                <th style="width: 200px;" class="text-end bg-danger bg-opacity-75">Amount to be paid (₹)</th>
                <th style="min-width: 280px;">Remarks</th>
                <th style="width: 80px;" class="text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngIf="filteredRows.length === 0">
                <td colspan="6" class="text-center py-5 text-muted">
                  <i class="bi bi-inbox fs-2 d-block text-secondary mb-2"></i>
                  No vendor payment rows match your criteria. Click <strong>Add Vendor Payment Row</strong> to get started.
                </td>
              </tr>

              <tr *ngFor="let row of filteredRows; let idx = index" class="vp-row">
                <!-- S.No -->
                <td class="text-center fw-bold text-muted" style="font-size: 0.85rem;">
                  {{ idx + 1 }}
                </td>

                <!-- Date Picker -->
                <td>
                  <input type="date"
                         class="form-control form-control-sm font-mono border-slate"
                         [(ngModel)]="row.date"
                         title="Pick Payment Request Date">
                </td>

                <!-- Vendor Name (Dropdown only - No text field) -->
                <td>
                  <select class="form-select form-select-sm fw-semibold text-dark border-slate"
                          [(ngModel)]="row.vendorName"
                          (ngModelChange)="onVendorSelected(row, $event)">
                    <option value="">-- Choose Vendor --</option>
                    <option *ngFor="let v of vendorList" [value]="v.vendorName">
                      {{ v.vendorName }}
                    </option>
                  </select>
                </td>

                <!-- Amount to be Paid -->
                <td class="text-end bg-danger bg-opacity-10">
                  <div class="input-group input-group-sm">
                    <span class="input-group-text bg-white border-danger border-opacity-25 text-danger fw-bold">₹</span>
                    <input type="number"
                           class="form-control form-control-sm text-end font-mono fw-bold text-danger border-danger border-opacity-50"
                           [(ngModel)]="row.amountToBePaid"
                           placeholder="0.00">
                  </div>
                </td>

                <!-- Remarks (Medium size Textarea) -->
                <td>
                  <textarea class="form-control form-control-sm border-slate"
                            rows="2"
                            style="font-size: 0.82rem; min-height: 48px; resize: vertical;"
                            placeholder="Enter remarks / description..."
                            [(ngModel)]="row.remarks"></textarea>
                </td>

                <!-- Action -->
                <td class="text-center">
                  <div class="d-flex align-items-center justify-content-center gap-1">
                    <button type="button" class="btn btn-sm btn-light text-primary border-0 p-1 rounded" (click)="duplicateRow(row)" title="Duplicate Row">
                      <i class="bi bi-copy"></i>
                    </button>
                    <button type="button" class="btn btn-sm btn-light text-danger border-0 p-1 rounded" (click)="deleteRow(row)" title="Delete Row">
                      <i class="bi bi-trash"></i>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>

            <!-- Table Footer: Grand Totals -->
            <tfoot class="table-light border-top-2 border-dark">
              <tr style="font-size: 0.88rem;">
                <td colspan="3" class="text-end fw-bold py-3 text-dark">
                  GRAND TOTAL REQUEST :
                </td>
                <td class="text-end fw-bolder py-3 text-danger font-mono bg-danger bg-opacity-25" style="font-size: 1.05rem;">
                  ₹ {{ grandTotalAmountToBePaid | number:'1.2-2' }}
                </td>
                <td colspan="2" class="text-muted small py-3">
                  Adding all "Amount to be paid"
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <!-- Bottom Card: Request Letterhead Preview & Signatures for Accounts Department -->
      <div class="card border-0 shadow-sm rounded-4 bg-white p-4">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 border-bottom pb-2">
          <h6 class="fw-bold text-dark mb-0 d-flex align-items-center gap-2">
            <i class="bi bi-file-earmark-check-fill text-success"></i> Accounts Department Approval Details
          </h6>
          <span class="text-muted small">These will appear on the extracted Letterhead PDF payment request.</span>
        </div>

        <div class="row g-3">
          <div class="col-md-4">
            <label class="form-label small fw-bold text-muted mb-1">Prepared By (Engineer / Executive):</label>
            <input type="text" class="form-control form-control-sm fw-semibold" [(ngModel)]="preparedBy" placeholder="DINESH KUMAR">
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-bold text-muted mb-1">Checked By (Project Manager):</label>
            <input type="text" class="form-control form-control-sm fw-semibold" [(ngModel)]="checkedBy" placeholder="K KARTHIKEYAN">
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-bold text-muted mb-1">Approved By (Accounts / Finance Dept):</label>
            <input type="text" class="form-control form-control-sm fw-semibold" [(ngModel)]="approvedBy" placeholder="Accounts Department">
          </div>
        </div>

        <div class="alert alert-light border mt-3 mb-0 p-3 rounded-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div class="d-flex align-items-center gap-2">
            <i class="bi bi-info-circle-fill text-primary fs-5"></i>
            <div>
              <div class="fw-bold text-dark small">Total Amount in Words:</div>
              <div class="text-danger fw-bold font-mono">{{ amountInWords(grandTotalAmountToBePaid) }}</div>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-outline-danger fw-bold px-3" (click)="exportToPdf()">
              <i class="bi bi-file-earmark-pdf-fill me-1"></i> Extract PDF with Letterhead
            </button>
          </div>
        </div>
      </div>
      </ng-container>

      <!-- ============================================================= -->
      <!-- TAB 2: PAYMENT PENDING LIST (CRUD + PO/WO Drawer + Paid Check)-->
      <!-- ============================================================= -->
      <ng-container *ngIf="activeTab === 'pending'">
        <!-- Pending List KPI Cards -->
        <div class="row g-3 mb-3">
          <div class="col-sm-6 col-md-4">
            <div class="kpi-card p-3 rounded-3 bg-white border shadow-xs d-flex align-items-center gap-3">
              <div class="kpi-icon-box bg-warning-subtle text-warning-emphasis rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
                <i class="bi bi-hourglass-split fs-5"></i>
              </div>
              <div>
                <div class="text-muted small fw-semibold">Pending Vendors</div>
                <h5 class="fw-bold mb-0 text-dark">{{ unpaidPendingCount }} <small class="text-muted fw-normal fs-7">/ {{ pendingRows.length }} Total</small></h5>
              </div>
            </div>
          </div>
          <div class="col-sm-6 col-md-4">
            <div class="kpi-card p-3 rounded-3 bg-warning-subtle border border-warning-subtle shadow-xs d-flex align-items-center gap-3">
              <div class="kpi-icon-box bg-warning text-dark rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
                <i class="bi bi-currency-rupee fs-5"></i>
              </div>
              <div>
                <div class="text-warning-emphasis small fw-bold text-uppercase">Total Pending Payment</div>
                <h4 class="fw-bolder mb-0 text-dark font-mono">₹ {{ totalPendingUnpaidAmount | number:'1.2-2' }}</h4>
              </div>
            </div>
          </div>
          <div class="col-12 col-md-4">
            <div class="kpi-card p-3 rounded-3 bg-success-subtle border border-success-subtle shadow-xs d-flex align-items-center gap-3">
              <div class="kpi-icon-box bg-success text-white rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
                <i class="bi bi-check2-all fs-5"></i>
              </div>
              <div>
                <div class="text-success small fw-bold text-uppercase">Payments Made ({{ paidPendingCount }})</div>
                <h4 class="fw-bolder mb-0 text-success font-mono">₹ {{ totalPendingPaidAmount | number:'1.2-2' }}</h4>
              </div>
            </div>
          </div>
        </div>

        <!-- Search & Status Filter Toolbar -->
        <div class="card border-0 shadow-xs rounded-3 mb-3 bg-white">
          <div class="card-body p-2.5 d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div class="d-flex flex-wrap align-items-center gap-2">
              <div class="search-box position-relative" style="min-width: 260px;">
                <i class="bi bi-search position-absolute top-50 start-0 translate-middle-y ms-2.5 text-muted small"></i>
                <input type="text"
                       class="form-control form-control-sm ps-4"
                       placeholder="Search vendor name..."
                       [(ngModel)]="pendingSearchQuery">
              </div>

              <div class="btn-group btn-group-sm" role="group">
                <button type="button" class="btn fw-semibold"
                        [ngClass]="pendingStatusFilter === 'ALL' ? 'btn-dark' : 'btn-outline-secondary'"
                        (click)="pendingStatusFilter = 'ALL'">
                  All ({{ pendingRows.length }})
                </button>
                <button type="button" class="btn fw-semibold"
                        [ngClass]="pendingStatusFilter === 'PENDING' ? 'btn-warning text-dark' : 'btn-outline-secondary'"
                        (click)="pendingStatusFilter = 'PENDING'">
                  Pending ({{ unpaidPendingCount }})
                </button>
                <button type="button" class="btn fw-semibold"
                        [ngClass]="pendingStatusFilter === 'PAID' ? 'btn-success' : 'btn-outline-secondary'"
                        (click)="pendingStatusFilter = 'PAID'">
                  Paid ({{ paidPendingCount }})
                </button>
              </div>
            </div>

            <div class="small text-muted">
              <i class="bi bi-info-circle me-1 text-primary"></i>Click any <strong>Vendor Name</strong> to view PO/WO &amp; Due Date details.
            </div>
          </div>
        </div>

        <!-- Payment Pending List Table -->
        <div class="card border-0 shadow-sm rounded-4 overflow-hidden bg-white mb-4">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0 vp-table">
              <thead class="table-dark text-white">
                <tr style="font-size: 0.82rem;">
                  <th style="width: 65px;" class="text-center">S.NO</th>
                  <th style="min-width: 340px;">Vendor Name</th>
                  <th style="width: 190px;" class="text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngIf="loadingPending">
                  <td colspan="3" class="text-center py-5 text-muted">
                    <div class="spinner-border spinner-border-sm text-primary me-2"></div>
                    Loading Payment Pending List...
                  </td>
                </tr>
                <tr *ngIf="!loadingPending && filteredPendingRows.length === 0">
                  <td colspan="3" class="text-center py-5 text-muted">
                    <i class="bi bi-clipboard-check fs-2 d-block text-secondary mb-2"></i>
                    No payment pending entries found. Click <strong>Add Vendor</strong> to add a reference row.
                  </td>
                </tr>

                <ng-container *ngFor="let prow of filteredPendingRows; let pIdx = index">
                  <!-- Main Pending Row -->
                  <tr class="vp-row">
                    <!-- S.NO -->
                    <td class="text-center fw-bold text-muted font-mono" style="font-size: 0.85rem;">
                      {{ pIdx + 1 }}
                    </td>

                    <!-- Vendor Name Dropdown + Compact Chevron Expander -->
                    <td>
                      <div class="d-flex align-items-center gap-2">
                        <select class="form-select form-select-sm fw-semibold text-dark border-slate"
                                style="max-width: 420px;"
                                [(ngModel)]="prow.vendorName"
                                (ngModelChange)="onPendingVendorSelected(prow, $event)">
                          <option value="">-- Choose Vendor --</option>
                          <option *ngFor="let v of vendorList" [value]="v.vendorName">
                            {{ v.vendorName }}
                          </option>
                        </select>

                        <button *ngIf="prow.vendorName"
                                type="button"
                                class="btn btn-sm p-0 rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0"
                                [ngClass]="prow.expanded ? 'btn-primary text-white' : 'btn-outline-primary'"
                                style="width: 28px; height: 28px;"
                                (click)="togglePendingVendorPoWos(prow)"
                                title="View PO/WO details for {{ prow.vendorName }}">
                          <i class="bi" [ngClass]="prow.expanded ? 'bi-chevron-up' : 'bi-chevron-down'"></i>
                        </button>
                      </div>
                    </td>

                    <!-- Action: Delete -->
                    <td class="text-center">
                      <button type="button"
                              class="btn btn-sm btn-light text-danger border-0 p-1 rounded"
                              (click)="deletePendingRow(prow)"
                              title="Delete Row">
                        <i class="bi bi-trash"></i>
                      </button>
                    </td>
                  </tr>

                  <!-- Expandable PO/WO Description Drawer for Selected Vendor -->
                  <tr *ngIf="prow.expanded" class="bg-light">
                    <td colspan="3" class="p-3 border-bottom">
                      <div class="bg-white border rounded-3 p-3 shadow-xs">
                        <div class="pb-2 mb-2 border-bottom">
                          <!-- Line 1: Title & Count -->
                          <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1.5">
                            <span class="fw-bold text-dark small">
                              <i class="bi bi-file-earmark-text-fill text-primary me-1"></i>
                              PO / WO History — {{ prow.vendorName }}
                            </span>
                            <span *ngIf="prow.poWos && prow.poWos.length > 0" class="text-muted small font-mono">
                              Showing {{ getVisiblePoWos(prow).length }} of {{ prow.poWos.length }} PO/WO(s) (Newest First)
                            </span>
                          </div>

                          <!-- Line 2: Credit, Pending Balance, Paid & Add Payment -->
                          <div class="d-flex flex-wrap align-items-center gap-2">
                            <span *ngIf="prow.vendorCreditDays" class="badge bg-info-subtle text-info-emphasis border font-mono" style="font-size: 0.72rem;">
                              Credit: {{ prow.vendorCreditDays }}
                            </span>
                            <span *ngIf="prow.vendorDueToPay !== undefined" class="badge bg-danger-subtle text-danger border font-mono" style="font-size: 0.72rem;">
                              Pending Balance: ₹ {{ prow.vendorDueToPay | number:'1.2-2' }}
                            </span>
                            <span *ngIf="prow.totalLedgerPaid && prow.totalLedgerPaid > 0" class="badge bg-success-subtle text-success border font-mono" style="font-size: 0.72rem;">
                              Paid: ₹ {{ prow.totalLedgerPaid | number:'1.2-2' }}
                            </span>
                            <button type="button"
                                    class="btn btn-xs btn-success text-white fw-bold px-2.5 py-0.5 shadow-xs d-inline-flex align-items-center gap-1"
                                    (click)="openVendorPaymentModal(prow)"
                                    title="Record partial or full payments (Date, Payment Made, UTR No.) and update Vendor Ledger">
                              <i class="bi bi-cash-coin"></i> Add Payment
                            </button>
                          </div>
                        </div>

                        <!-- Loading State -->
                        <div *ngIf="prow.loadingPoWos" class="text-center py-3 text-muted small">
                          <div class="spinner-border spinner-border-sm text-primary me-2"></div>
                          Loading PO/WO records for {{ prow.vendorName }}...
                        </div>

                        <!-- Empty State -->
                        <div *ngIf="!prow.loadingPoWos && (!prow.poWos || prow.poWos.length === 0)" class="text-center py-3 text-muted small">
                          <i class="bi bi-inbox me-1"></i> No PO/WO records found for <strong>{{ prow.vendorName }}</strong> in Vendor Ledger.
                        </div>

                        <!-- PO/WO Details Table: Date | PO/WO No. | Invoice No. | Amount | Due Date | Paid -->
                        <div *ngIf="!prow.loadingPoWos && prow.poWos && prow.poWos.length > 0">
                          <table class="table table-sm table-bordered align-middle mb-2" style="font-size: 0.79rem;">
                            <thead class="table-light text-uppercase text-secondary" style="font-size: 0.72rem;">
                              <tr>
                                <th style="width: 110px;">Date</th>
                                <th style="min-width: 170px;">PO / WO No.</th>
                                <th style="min-width: 130px;">Invoice No.</th>
                                <th style="width: 135px;" class="text-end">Amount (₹)</th>
                                <th style="width: 120px;" class="text-center">Due Date</th>
                                <th style="width: 165px;" class="text-center">Payment Made</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr *ngFor="let po of getVisiblePoWos(prow); let poIdx = index"
                                  [class.table-success]="po.isPaid">
                                <td class="font-mono text-nowrap">{{ formatPendingDate(po.date) }}</td>
                                <td class="font-mono fw-semibold text-primary">
                                  {{ po.poWoNo }}
                                  <span *ngIf="po.sourceLabel" class="badge bg-light text-secondary border ms-1 fw-normal" style="font-size: 0.65rem;">{{ po.sourceLabel }}</span>
                                </td>
                                <td class="font-mono text-dark">{{ po.invoiceNo || '—' }}</td>
                                <td class="text-end font-mono fw-bold text-dark">₹ {{ po.amount | number:'1.2-2' }}</td>
                                <td class="text-center font-mono text-nowrap">
                                  <span class="badge px-2 py-1"
                                        [ngClass]="po.isPaid ? 'bg-success-subtle text-success border border-success-subtle' : (po.isOverdue ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-light text-dark border')">
                                    {{ formatPendingDate(po.dueDate) }}
                                  </span>
                                </td>
                                <td class="text-center">
                                  <div class="d-inline-flex align-items-center justify-content-center gap-2 flex-wrap">
                                    <input type="checkbox"
                                           class="form-check-input m-0"
                                           style="width: 17px; height: 17px;"
                                           [checked]="po.isPaid"
                                           [disabled]="true"
                                           [id]="'powo_paid_' + prow.localId + '_' + poIdx"
                                           title="Automatically ticked once payment covers this PO/WO">
                                    <input *ngIf="po.isPaid"
                                           type="date"
                                           class="form-control form-control-sm font-mono py-0 px-1.5 border-success border-opacity-50 bg-white"
                                           style="width: 118px; height: 24px; font-size: 0.72rem;"
                                           [(ngModel)]="po.paidDate"
                                           (change)="onPoWoPaidDateChanged(prow, po)"
                                           title="Enter payment date">
                                    <span *ngIf="!po.isPaid && po.partialPaidAmount && po.partialPaidAmount > 0"
                                          class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle font-mono px-1.5 py-0.5"
                                          style="font-size: 0.66rem;"
                                          title="Partial payment applied; remaining balance pending">
                                      ₹ {{ po.partialPaidAmount | number:'1.0-0' }} paid
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          <!-- [+] Load 5 More PO/WO Button -->
                          <div *ngIf="(prow.visiblePoWoCount || 5) < prow.poWos.length" class="text-center mt-2">
                            <button type="button"
                                    class="btn btn-sm btn-outline-primary fw-bold px-3 py-1 rounded-pill shadow-xs d-inline-flex align-items-center gap-1.5"
                                    (click)="showMorePoWos(prow)">
                              <i class="bi bi-plus-circle-fill"></i>
                              <span>[+] Show 5 More ({{ prow.poWos.length - (prow.visiblePoWoCount || 5) }} remaining)</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                </ng-container>
              </tbody>

              <!-- Table Footer: Totals (Summation of all PO/WO) -->
              <tfoot class="table-light border-top-2 border-dark">
                <tr style="font-size: 0.88rem;">
                  <td colspan="2" class="text-end fw-bold py-3 text-dark">
                    TOTAL PAYMENT (ALL PO/WO) :
                  </td>
                  <td class="text-end fw-bolder py-3 text-warning-emphasis font-mono bg-warning-subtle px-3" style="font-size: 1rem;">
                    ₹ {{ totalPendingAllAmount | number:'1.2-2' }}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <!-- Bottom Add Vendor Bar inside the Box -->
          <div class="p-2.5 px-3 bg-light border-top d-flex flex-wrap align-items-center justify-content-between gap-2">
            <button type="button"
                    class="btn btn-sm btn-primary fw-bold px-3 shadow-xs d-inline-flex align-items-center gap-1.5"
                    (click)="addPendingRow()">
              <i class="bi bi-plus-circle-fill"></i>
              <span>Add Vendor</span>
            </button>
            <span class="text-muted small">
              Payment amount auto-sums from <strong>Client Expenses</strong> &amp; <strong>Warehouse Expenses</strong> for each vendor.
            </span>
          </div>
        </div>
      </ng-container>

      <!-- ============================================================= -->
      <!-- MODAL: VENDOR PAYMENT ENTRY (DATE, PAYMENT MADE, UTR NO.)     -->
      <!-- Static Backdrop: Does NOT close on outside click; use 'X'     -->
      <!-- ============================================================= -->
      <div *ngIf="isVendorPaymentModalOpen && activePaymentModalRow"
           class="modal fade show d-block"
           tabindex="-1"
           role="dialog"
           style="background: rgba(15, 23, 42, 0.55); z-index: 1080;">
        <div class="modal-dialog modal-dialog-centered modal-lg" role="document" (click)="$event.stopPropagation()">
          <div class="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
            <!-- Modal Header with '+' Add Row button and 'X' Cancel button -->
            <div class="modal-header bg-dark text-white py-3 px-4 d-flex align-items-center justify-content-between">
              <div>
                <h6 class="modal-title fw-bold mb-0 d-flex align-items-center gap-2">
                  <i class="bi bi-cash-coin text-warning"></i>
                  <span>Record Vendor Payments</span>
                </h6>
                <div class="small text-white-50 mt-0.5">{{ activePaymentModalRow.vendorName }}</div>
              </div>
              <div class="d-flex align-items-center gap-2">
                <button type="button"
                        class="btn btn-sm btn-success fw-bold px-2.5 py-1 d-inline-flex align-items-center gap-1 shadow-xs"
                        (click)="addVendorPaymentModalRow()"
                        title="Add new payment row">
                  <i class="bi bi-plus-lg"></i> Add Row
                </button>
                <button type="button"
                        class="btn btn-sm btn-outline-light rounded-circle d-inline-flex align-items-center justify-content-center p-0"
                        style="width: 30px; height: 30px;"
                        (click)="closeVendorPaymentModal()"
                        title="Cancel & Close">
                  <i class="bi bi-x-lg"></i>
                </button>
              </div>
            </div>

            <!-- Live Payment Allocation Summary Strip -->
            <div class="bg-light border-bottom px-4 py-2.5 d-flex flex-wrap align-items-center justify-content-between gap-2 small">
              <div>
                <span class="text-muted">Total PO/WO Bills:</span>
                <strong class="font-mono text-dark ms-1">₹ {{ modalTotalBillsAmount | number:'1.2-2' }}</strong>
              </div>
              <div>
                <span class="text-muted">Total Paid:</span>
                <strong class="font-mono text-success ms-1">₹ {{ modalTotalPaidAmount | number:'1.2-2' }}</strong>
              </div>
              <div>
                <span class="text-muted">Remaining Pending:</span>
                <strong class="font-mono ms-1" [ngClass]="modalRemainingPendingAmount > 0 ? 'text-danger' : 'text-success'">
                  ₹ {{ modalRemainingPendingAmount | number:'1.2-2' }}
                </strong>
              </div>
            </div>

            <!-- Modal Body: Payments Table (Date, Payment Made, UTR No., Delete) -->
            <div class="modal-body p-4 bg-white" style="max-height: 58vh; overflow-y: auto;">
              <div *ngIf="vendorPaymentModalRows.length === 0" class="text-center py-4 text-muted bg-light rounded-3 border">
                <i class="bi bi-receipt fs-3 d-block mb-1 text-secondary"></i>
                <div class="small mb-2">No payments recorded yet for <strong>{{ activePaymentModalRow.vendorName }}</strong>.</div>
                <button type="button" class="btn btn-sm btn-success fw-bold px-3" (click)="addVendorPaymentModalRow()">
                  <i class="bi bi-plus-lg me-1"></i> Add 1st Payment
                </button>
              </div>

              <table *ngIf="vendorPaymentModalRows.length > 0" class="table table-sm table-bordered align-middle mb-0">
                <thead class="table-light text-uppercase text-secondary" style="font-size: 0.72rem;">
                  <tr>
                    <th style="width: 45px;" class="text-center">#</th>
                    <th style="width: 155px;">Date</th>
                    <th style="width: 185px;" class="text-end">Payment Made (₹)</th>
                    <th>UTR No.</th>
                    <th style="width: 60px;" class="text-center">Delete</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let pm of vendorPaymentModalRows; let pmIdx = index">
                    <td class="text-center text-muted font-mono small fw-bold">{{ pmIdx + 1 }}</td>
                    <td>
                      <input type="date"
                             class="form-control form-control-sm font-mono"
                             [(ngModel)]="pm.date"
                             (ngModelChange)="pm.isModified = true">
                    </td>
                    <td>
                      <div class="input-group input-group-sm">
                        <span class="input-group-text bg-light fw-bold text-success">₹</span>
                        <input type="number"
                               step="any"
                               min="0"
                               class="form-control form-control-sm text-end font-mono fw-bold text-success"
                               [(ngModel)]="pm.amount"
                               (ngModelChange)="pm.isModified = true"
                               placeholder="0.00">
                      </div>
                    </td>
                    <td>
                      <input type="text"
                             class="form-control form-control-sm font-mono"
                             [(ngModel)]="pm.urnNumber"
                             (ngModelChange)="pm.isModified = true"
                             placeholder="Enter UTR / Reference No.">
                    </td>
                    <td class="text-center">
                      <button type="button"
                              class="btn btn-sm btn-outline-danger border-0 p-1"
                              (click)="deleteVendorPaymentModalRow(pmIdx)"
                              title="Delete payment row">
                        <i class="bi bi-trash3"></i>
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>

              <div class="small text-muted mt-3">
                <i class="bi bi-info-circle-fill text-primary me-1"></i>
                Payments are applied automatically to the oldest PO/WO bills first (FIFO) and synced directly to <strong>Vendor Ledger</strong>.
              </div>
            </div>

            <!-- Modal Footer -->
            <div class="modal-footer bg-light border-top py-2.5 px-4 d-flex justify-content-between align-items-center">
              <button type="button" class="btn btn-sm btn-outline-secondary px-3 fw-semibold" (click)="closeVendorPaymentModal()">
                <i class="bi bi-x-lg me-1"></i> Cancel
              </button>
              <button type="button"
                      class="btn btn-sm btn-success px-4 fw-bold shadow-sm d-inline-flex align-items-center gap-1.5"
                      [disabled]="savingVendorPayments"
                      (click)="saveVendorPaymentModal()">
                <span *ngIf="savingVendorPayments" class="spinner-border spinner-border-sm"></span>
                <i *ngIf="!savingVendorPayments" class="bi bi-check2-circle"></i>
                <span>{{ savingVendorPayments ? 'Saving...' : 'Save & Update Vendor Ledger' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .vendor-payment-page {
      background-color: #f8fafc;
      min-height: 100vh;
    }
    .vp-table th {
      font-weight: 700;
      letter-spacing: 0.02em;
      vertical-align: middle;
      padding: 0.65rem 0.5rem;
    }
    .vp-table td {
      padding: 0.6rem 0.5rem;
      vertical-align: middle;
    }
    .vp-row:hover {
      background-color: #f1f5f9;
    }
    .border-slate {
      border-color: #cbd5e1;
    }
    .border-slate:focus {
      border-color: #0284c7;
      box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.15);
    }
    .client-chip {
      background-color: #f8fafc;
      border: 1px solid #bfdbfe;
      transition: all 0.15s ease;
    }
    .client-chip:hover {
      background-color: #eff6ff;
      border-color: #93c5fd;
    }
    .btn-close-chip {
      width: 16px;
      height: 16px;
      font-size: 0.85rem;
      opacity: 0.75;
      transition: opacity 0.15s ease;
    }
    .btn-close-chip:hover {
      opacity: 1;
    }
    .font-mono {
      font-family: SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
    }
    .btn-xs {
      font-size: 0.7rem;
      padding: 1px 4px;
    }
    .vp-top-tabs {
      padding: 5px;
      gap: 6px;
    }
    .vp-top-tab-btn {
      font-size: 0.92rem;
      padding: 8px 18px;
      font-weight: 700;
    }
    .vp-top-tab-btn i {
      font-size: 1rem;
    }
  `]
})
export class VendorPaymentComponent implements OnInit {
  private http = inject(HttpClient);
  private vendorLedgerService = inject(VendorLedgerService);
  private projectService = inject(ProjectService);
  private cdr = inject(ChangeDetectorRef);

  private apiUrl = 'http://localhost:2000/api/billing/vendor-payments';
  private pendingApiUrl = 'http://localhost:2000/api/billing/payment-pending';
  private storageKey = 'solar_vendor_payment_requests_v2';
  private pendingStorageKey = 'solar_vendor_payment_pending_list_v1';

  // Active Tab: 'request' (Vendor Payment Request) | 'pending' (Payment Pending List)
  activeTab: 'request' | 'pending' = 'request';

  // Payment Pending List state
  pendingRows: PaymentPendingRow[] = [];
  loadingPending = false;
  pendingSearchQuery = '';
  pendingStatusFilter: 'ALL' | 'PENDING' | 'PAID' = 'ALL';

  // Quick Add Bar state (Dropdown from Vendor Ledger + Add button)
  newPendingVendorName = '';
  newPendingPaymentAmount: number | null = null;
  newPendingVendorLedgerDue: number | null = null;
  loadingNewPendingVendorDue = false;

  // Vendor Payment Popup Modal State (Date, Payment Made, UTR No.) -> Synced with Vendor Ledger
  isVendorPaymentModalOpen = false;
  activePaymentModalRow: PaymentPendingRow | null = null;
  vendorPaymentModalRows: VendorPaymentModalRow[] = [];
  deletedVendorPaymentIds: number[] = [];
  savingVendorPayments = false;

  vendorList: (OfficeVendor & { description?: string })[] = [];
  clientPaymentOptions: { key: string; clientName: string; siteId: string; amount: number }[] = [];
  allSiteExpenses: any[] = [];

  rows: VendorPaymentRow[] = [];
  searchQuery = '';
  quoteCommonDate = new Date().toISOString().split('T')[0];

  preparedBy = 'DINESH KUMAR';
  checkedBy = 'K KARTHIKEYAN';
  approvedBy = 'Accounts Department';

  saving = false;
  savedNotice = false;

  ngOnInit(): void {
    this.loadVendors();
    this.loadClientsAndPayments();
    this.loadAllSiteExpenses();
    this.loadSavedOrSampleRows();
    this.loadPaymentPendingList();
  }

  // Load all expenses (Client Expenses + Warehouse Expenses) from SiteExpenseLedger
  loadAllSiteExpenses(): void {
    this.projectService.getExpenses().subscribe({
      next: (res) => {
        if (res.success && Array.isArray(res.data)) {
          this.allSiteExpenses = res.data;
          this.syncAllPendingRowBalances();
          this.cdr.markForCheck();
        }
      },
      error: () => {}
    });
  }

  private getRowPaidSum(row: PaymentPendingRow): number {
    if (row.poWos && row.poWos.length > 0) {
      return parseFloat(row.poWos.filter(p => p.isPaid).reduce((s, p) => s + (Number(p.amount) || 0), 0).toFixed(2));
    }
    let total = 0;
    if (row.paidPoWoMap) {
      for (const [k, v] of Object.entries(row.paidPoWoMap)) {
        if (v && v.isPaid) {
          if (v.amount !== undefined) {
            total += Number(v.amount) || 0;
          } else {
            const parts = k.split('|');
            if (parts.length >= 2) total += Number(parts[1]) || 0;
          }
        }
      }
    }
    return parseFloat(total.toFixed(2));
  }

  private syncAllPendingRowBalances(): void {
    if (!this.pendingRows.length || !this.allSiteExpenses.length) return;
    for (const row of this.pendingRows) {
      if (!row.vendorName) continue;
      const found = this.vendorList.find(v => v.vendorName === row.vendorName);
      const creditDaysNum = this.parseCreditDaysNumber(found?.creditDays || row.vendorCreditDays);
      const expSummary = this.buildExpensesSummaryForVendor(row.vendorName, creditDaysNum);
      if (expSummary.items.length > 0) {
        const syncedItems = this.applyPaidStateToPoWos(row, expSummary.items);
        if (!row.poWos || row.poWos.length === 0) {
          row.poWos = syncedItems;
        }
        const totalSummation = (row.poWos || syncedItems).reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const paidMade = this.getRowPaidSum(row);
        const pendingVal = Math.max(0, parseFloat((totalSummation - paidMade).toFixed(2)));
        row.vendorDueToPay = pendingVal;
        row.paymentAmount = pendingVal;
      }
    }
  }

  private normalizeVendorKey(name?: string): string {
    return (name || '')
      .toLowerCase()
      .replace(/^m\/s\.?\s*/i, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private matchesVendorName(expenseVendor?: string, targetVendor?: string): boolean {
    const eNorm = this.normalizeVendorKey(expenseVendor);
    const tNorm = this.normalizeVendorKey(targetVendor);
    if (!eNorm || !tNorm) return false;
    if (eNorm === tNorm) return true;
    if (eNorm.length >= 4 && tNorm.includes(eNorm)) return true;
    if (tNorm.length >= 4 && eNorm.includes(tNorm)) return true;
    const eWords = eNorm.split(' ');
    const tWords = tNorm.split(' ');
    if (eWords[0].length >= 4 && eWords[0] === tWords[0] && eWords.length >= 2 && tWords.length >= 2 && eWords[1] === tWords[1]) {
      return true;
    }
    return false;
  }

  private buildExpensesSummaryForVendor(vendorName: string, creditDaysNum: number): { items: PendingPoWoDetail[]; totalSum: number } {
    const todayIso = new Date().toISOString().split('T')[0];
    const items: PendingPoWoDetail[] = [];
    let totalSum = 0;

    for (const exp of (this.allSiteExpenses || [])) {
      const vMatch = this.matchesVendorName(exp.vendorName || exp.vendor, vendorName);
      if (!vMatch) continue;

      const expDate = (exp.expenseDate || exp.date || '').substring(0, 10);
      const poNo = (exp.referenceNo || '').trim() || (exp.paymentThrough ? `${exp.paymentThrough}-${exp.id}` : `EXP-${exp.id}`);
      const invNo = (exp.invoiceNo || '').trim();
      const amt = Number(exp.amount) || 0;
      const isWh = (exp.siteId || '').toUpperCase().includes('WAREHOUSE');
      const sourceLabel = isWh ? 'Warehouse' : (exp.siteId || 'Client');
      const dueIso = this.computeDueDateIso(expDate, creditDaysNum);
      const poKey = `${poNo.toLowerCase()}|${amt}|${expDate}`;

      totalSum += amt;
      items.push({
        key: poKey,
        date: expDate,
        poWoNo: poNo,
        invoiceNo: invNo,
        amount: amt,
        dueDate: dueIso,
        isOverdue: Boolean(dueIso && dueIso < todayIso),
        sourceLabel
      });
    }

    items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return { items, totalSum: parseFloat(totalSum.toFixed(2)) };
  }

  // Load vendors from Vendor Ledger
  loadVendors(): void {
    this.vendorLedgerService.getVendors().subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.vendorList = res.data;
          this.cdr.markForCheck();
        }
      },
      error: (err) => {
        console.warn('Could not load vendors from API, fallback to default vendor list:', err);
        this.vendorList = [
          { id: 1, vendorName: 'DAHANUKAR', category: 'Structures', contactNo: '9049103252' },
          { id: 2, vendorName: 'VRM Structures', category: 'Structures', contactNo: '9840012345' },
          { id: 3, vendorName: 'Delhivery Freight Logistics', category: 'Logistics', contactNo: '1800100200' },
          { id: 4, vendorName: 'Waaree Energies Ltd', category: 'Solar Modules', contactNo: '9876543210' },
          { id: 5, vendorName: 'Luminous Solar Inverters', category: 'Inverters', contactNo: '9876543211' }
        ] as any;
        this.cdr.markForCheck();
      }
    });
  }

  // Load clients and receipts from Client Payments Ledger
  loadClientsAndPayments(): void {
    this.projectService.getPayments().subscribe({
      next: (res) => {
        if (res.success && res.data && res.data.length > 0) {
          // Group or map unique client payments
          const map = new Map<string, { key: string; clientName: string; siteId: string; amount: number }>();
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
          this.clientPaymentOptions = Array.from(map.values());
          this.cdr.markForCheck();
        } else {
          this.fallbackClientOptions();
        }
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

  // Create an empty row by default as per requirement
  createEmptyRow(): VendorPaymentRow {
    const today = this.quoteCommonDate || new Date().toISOString().split('T')[0];
    return {
      id: 'row_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      date: today,
      vendorName: '',
      selectedClients: [],
      clientPaymentsAmount: 0,
      amountToBePaid: 0,
      isManuallyOverridden: false,
      remarks: ''
    };
  }

  // Load existing or default empty rows
  loadSavedOrSampleRows(): void {
    try {
      const cached = localStorage.getItem(this.storageKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.rows = parsed;
          return;
        }
      }
    } catch (e) {}

    // Fallback: Default empty row
    this.resetSampleRows();
  }

  resetSampleRows(): void {
    this.rows = [this.createEmptyRow()];
    this.cdr.markForCheck();
  }

  addRow(): void {
    this.rows.push(this.createEmptyRow());
    this.cdr.markForCheck();
  }

  duplicateRow(r: VendorPaymentRow): void {
    const cloned: VendorPaymentRow = {
      ...r,
      id: 'row_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      selectedClients: r.selectedClients.map(c => ({ ...c }))
    };
    this.rows.push(cloned);
    this.cdr.markForCheck();
  }

  deleteRow(r: VendorPaymentRow): void {
    this.rows = this.rows.filter(item => item.id !== r.id);
    this.cdr.markForCheck();
  }

  clearAllRows(): void {
    if (confirm('Are you sure you want to clear all vendor payment rows?')) {
      this.rows = [];
      this.cdr.markForCheck();
    }
  }

  applyDateToAllRows(): void {
    if (this.quoteCommonDate) {
      this.rows.forEach(r => r.date = this.quoteCommonDate);
      this.cdr.markForCheck();
    }
  }

  // Vendor selection handler
  onVendorSelected(row: VendorPaymentRow, vendorName: string): void {
    if (vendorName === '__custom__') {
      row.vendorName = '';
      return;
    }
    row.vendorName = vendorName;
    const found = this.vendorList.find(v => v.vendorName === vendorName);
    if (found) {
      row.vendorId = found.id;
    }
    this.cdr.markForCheck();
  }

  isCustomVendor(vendorName: string): boolean {
    if (!vendorName) return false;
    return !this.vendorList.some(v => v.vendorName === vendorName);
  }

  onCustomVendorTyped(row: VendorPaymentRow): void {
    // Keep custom vendor name
    this.cdr.markForCheck();
  }

  // Client dropdown chosen: adds multiple clients with SP number to this row
  onClientDropdownChosen(row: VendorPaymentRow, selectElem: HTMLSelectElement): void {
    const key = selectElem.value;
    if (!key) return;

    const opt = this.clientPaymentOptions.find(o => o.key === key);
    if (opt) {
      row.selectedClients.push({
        id: 'cl_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
        clientName: opt.clientName,
        siteId: opt.siteId,
        paymentAmount: opt.amount
      });
      this.recalculateRowAmounts(row);
    }

    selectElem.value = '';
    this.cdr.markForCheck();
  }

  // Remove client chip (Cancel option as requested)
  removeClientFromRow(row: VendorPaymentRow, clientIdx: number): void {
    row.selectedClients.splice(clientIdx, 1);
    this.recalculateRowAmounts(row);
    this.cdr.markForCheck();
  }

  // Automatically recalculate client payments sum and default amountToBePaid
  private recalculateRowAmounts(row: VendorPaymentRow): void {
    const sum = row.selectedClients.reduce((acc, c) => acc + (Number(c.paymentAmount) || 0), 0);
    row.clientPaymentsAmount = sum;

    // Default amount to be paid to the sum unless user has manually entered another amount
    if (!row.isManuallyOverridden) {
      row.amountToBePaid = sum;
    }
  }

  // Manual editing of Client Payments cell
  onClientPaymentAmountEdited(row: VendorPaymentRow): void {
    if (!row.isManuallyOverridden) {
      row.amountToBePaid = Number(row.clientPaymentsAmount) || 0;
    }
  }

  // Manual editing of Amount to be Paid
  onAmountToBePaidManuallyEdited(row: VendorPaymentRow): void {
    row.isManuallyOverridden = true;
  }

  // Reset Amount to be Paid back to sum
  resetAmountToDefault(row: VendorPaymentRow): void {
    row.isManuallyOverridden = false;
    this.recalculateRowAmounts(row);
    this.cdr.markForCheck();
  }

  // Totals
  get filteredRows(): VendorPaymentRow[] {
    if (!this.searchQuery.trim()) {
      return this.rows;
    }
    const q = this.searchQuery.toLowerCase();
    return this.rows.filter(r =>
      (r.vendorName || '').toLowerCase().includes(q) ||
      (r.remarks || '').toLowerCase().includes(q) ||
      r.selectedClients.some(c => (c.clientName || '').toLowerCase().includes(q) || (c.siteId || '').toLowerCase().includes(q))
    );
  }

  get totalClientsCount(): number {
    return this.rows.reduce((sum, r) => sum + r.selectedClients.length, 0);
  }

  get grandTotalClientPayments(): number {
    return this.rows.reduce((sum, r) => sum + (Number(r.clientPaymentsAmount) || 0), 0);
  }

  get grandTotalAmountToBePaid(): number {
    return this.rows.reduce((sum, r) => sum + (Number(r.amountToBePaid) || 0), 0);
  }

  // Save to DB and LocalStorage
  saveQuote(): void {
    this.saving = true;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.rows));
    } catch (e) {}

    const payload = {
      quoteDate: this.quoteCommonDate || new Date().toISOString().split('T')[0],
      title: 'Vendor Payment Request to Accounts Department',
      items: this.rows,
      totalAmountToBePaid: this.grandTotalAmountToBePaid,
      preparedBy: this.preparedBy,
      approvedBy: this.approvedBy
    };

    this.http.post(this.apiUrl, payload).subscribe({
      next: () => {
        this.saving = false;
        this.flashSaved();
      },
      error: () => {
        this.saving = false;
        // Still saved in local storage!
        this.flashSaved();
      }
    });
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
    if (this.rows.length === 0) {
      alert('No vendor payment rows to export.');
      return;
    }

    const data = this.rows.map((r, idx) => {
      return {
        'S.No': idx + 1,
        'Date': r.date,
        'Vendor Name': r.vendorName || 'N/A',
        'Amount to be paid (₹)': Number(r.amountToBePaid) || 0,
        'Remarks': r.remarks || ''
      };
    });

    // Append grand total row
    data.push({
      'S.No': 'TOTAL' as any,
      'Date': '',
      'Vendor Name': '',
      'Amount to be paid (₹)': this.grandTotalAmountToBePaid,
      'Remarks': 'Requested for Accounts Department'
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Vendor_Payment_Requests');
    XLSX.writeFile(wb, `Vendor_Payment_Request_${new Date().toISOString().split('T')[0]}.xlsx`);
  }

  // Extract to PDF with official Sathlokhar Letterhead (Screenshot 2 Header and Screenshot 3 Footer)
  exportToPdf(): void {
    if (this.rows.length === 0) {
      alert('No vendor payment rows to extract.');
      return;
    }

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = 210;
    const pageH = 297;
    const margin = 10;
    const contentW = pageW - margin * 2;

    const headerH = 35; // Sathlokhar Header Letterhead Banner
    const footerH = 28; // Sathlokhar Footer Letterhead Banner
    const footerTopY = pageH - footerH;

    const addLetterhead = (pageNum: number) => {
      try {
        doc.addImage(SATHLOKHAR_HEADER_BASE64, 'PNG', 0, 0, pageW, headerH);
      } catch (e) {}
      try {
        doc.addImage(SATHLOKHAR_FOOTER_BASE64, 'PNG', 0, footerTopY, pageW, footerH);
      } catch (e) {}
    };

    addLetterhead(1);

    let y = headerH + 3;

    // Document Title Banner for Accounts Department
    doc.setDrawColor(0, 0, 0);
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, 11, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('VENDOR PAYMENT REQUEST TO ACCOUNTS DEPARTMENT', pageW / 2, y + 5.5, { align: 'center' });
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`Payment Request Date: ${this.quoteCommonDate || new Date().toISOString().split('T')[0]}  |  Ref: VPR-${Date.now().toString().slice(-6)}`, pageW / 2, y + 9.5, { align: 'center' });
    y += 13;

    // Build Table Body (S.No, Date, Vendor Name, Amount to be paid, Remarks)
    const bodyRows = this.rows.map((r, idx) => {
      return [
        idx + 1,
        r.date || '',
        r.vendorName || '-',
        (Number(r.amountToBePaid) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        r.remarks || '-'
      ];
    });

    // Grand Total Row
    bodyRows.push([
      '',
      '',
      'TOTAL AMOUNT TO BE PAID :',
      (Number(this.grandTotalAmountToBePaid) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      ''
    ]);

    autoTable(doc, {
      startY: y,
      margin: { top: headerH + 3, bottom: footerH + 3, left: margin, right: margin },
      tableWidth: contentW,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.5, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.25, valign: 'middle' },
      headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize: 8 },
      head: [
        ['S.No', 'Date', 'Vendor Name', 'Amount to be paid (INR)', 'Remarks']
      ],
      body: bodyRows,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 62, fontStyle: 'bold' },
        3: { cellWidth: 35, halign: 'right', fontStyle: 'bold' },
        4: { cellWidth: 55 }
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.row.index === bodyRows.length - 1) {
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.fillColor = [254, 226, 226];
          hookData.cell.styles.textColor = [159, 18, 57];
        }
      },
      didDrawPage: () => {
        addLetterhead(doc.getNumberOfPages());
      }
    });

    let finalY = (doc as any).lastAutoTable.finalY + 4;

    // Check if signatures fit on current page or need a new page
    if (finalY + 28 > footerTopY) {
      doc.addPage();
      addLetterhead(doc.getNumberOfPages());
      finalY = headerH + 6;
    }

    // Amount in Words
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.text(`Total Amount in Words: ${this.amountInWords(this.grandTotalAmountToBePaid)}`, margin, finalY);
    finalY += 5;

    // Signatures Box
    const signBoxH = 18;
    const thirdW = contentW / 3;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);
    doc.rect(margin, finalY, contentW, signBoxH);

    doc.line(margin + thirdW, finalY, margin + thirdW, finalY + signBoxH);
    doc.line(margin + thirdW * 2, finalY, margin + thirdW * 2, finalY + signBoxH);

    doc.setFontSize(7.5);
    doc.text('PREPARED BY', margin + thirdW / 2, finalY + 4, { align: 'center' });
    doc.text(this.preparedBy || 'DINESH KUMAR', margin + thirdW / 2, finalY + signBoxH - 2.5, { align: 'center' });

    doc.text('CHECKED BY', margin + thirdW + thirdW / 2, finalY + 4, { align: 'center' });
    doc.text(this.checkedBy || 'K KARTHIKEYAN', margin + thirdW + thirdW / 2, finalY + signBoxH - 2.5, { align: 'center' });

    doc.text('APPROVED (ACCOUNTS DEPT)', margin + thirdW * 2 + thirdW / 2, finalY + 4, { align: 'center' });
    doc.text(this.approvedBy || 'Accounts Department', margin + thirdW * 2 + thirdW / 2, finalY + signBoxH - 2.5, { align: 'center' });

    doc.save(`Vendor_Payment_Request_${new Date().toISOString().split('T')[0]}.pdf`);
  }

  // =========================================================================
  // PAYMENT PENDING LIST: CRUD, PO/WO EXPANDER (5 AT A TIME), PERSISTENCE
  // =========================================================================

  switchToPendingTab(): void {
    this.activeTab = 'pending';
    if (this.pendingRows.length === 0 && !this.loadingPending) {
      this.loadPaymentPendingList();
    }
    this.cdr.markForCheck();
  }

  private parsePaidPoWoMap(remarks?: string): Record<string, { isPaid: boolean; paidDate: string | null; amount?: number }> {
    if (!remarks) return {};
    try {
      const parsed = JSON.parse(remarks);
      if (parsed && typeof parsed === 'object' && parsed.paidPoWos && typeof parsed.paidPoWos === 'object') {
        return parsed.paidPoWos;
      }
    } catch (e) {}
    return {};
  }

  private serializePaidPoWoMap(row: PaymentPendingRow): string {
    const map = row.paidPoWoMap || {};
    if (Object.keys(map).length === 0) return row.remarks && !row.remarks.startsWith('{') ? row.remarks : '';
    return JSON.stringify({ paidPoWos: map });
  }

  private applyPaidStateToPoWos(row: PaymentPendingRow, items: PendingPoWoDetail[]): PendingPoWoDetail[] {
    const map = row.paidPoWoMap || this.parsePaidPoWoMap(row.remarks);
    row.paidPoWoMap = map;
    return items.map(po => {
      const saved = map[po.key];
      return {
        ...po,
        isPaid: saved ? Boolean(saved.isPaid) : false,
        paidDate: saved ? (saved.paidDate || null) : null
      };
    });
  }

  private recalculatePendingRowFromPoWos(row: PaymentPendingRow): void {
    if (!row.poWos || row.poWos.length === 0) return;
    const totalSummation = row.poWos.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const paidMade = row.poWos
      .filter(p => p.isPaid)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const pendingBalance = Math.max(0, parseFloat((totalSummation - paidMade).toFixed(2)));
    row.vendorDueToPay = pendingBalance;
    row.paymentAmount = pendingBalance;
    row.isPaid = row.poWos.length > 0 && row.poWos.every(p => Boolean(p.isPaid));
  }

  onPoWoPaidToggled(row: PaymentPendingRow, po: PendingPoWoDetail, isPaid: boolean): void {
    po.isPaid = Boolean(isPaid);
    if (po.isPaid) {
      po.paidDate = po.paidDate || new Date().toISOString().split('T')[0];
    } else {
      po.paidDate = null;
    }
    row.paidPoWoMap = row.paidPoWoMap || {};
    row.paidPoWoMap[po.key] = {
      isPaid: po.isPaid,
      paidDate: po.paidDate || null,
      amount: Number(po.amount) || 0
    };
    this.recalculatePendingRowFromPoWos(row);
    row.remarks = this.serializePaidPoWoMap(row);
    this.persistPendingRow(row);
    this.cdr.markForCheck();
  }

  onPoWoPaidDateChanged(row: PaymentPendingRow, po: PendingPoWoDetail): void {
    row.paidPoWoMap = row.paidPoWoMap || {};
    row.paidPoWoMap[po.key] = {
      isPaid: Boolean(po.isPaid),
      paidDate: po.paidDate || null,
      amount: Number(po.amount) || 0
    };
    row.remarks = this.serializePaidPoWoMap(row);
    this.persistPendingRow(row);
    this.cdr.markForCheck();
  }

  private savePendingToLocalStorage(): void {
    try {
      const serializable = this.pendingRows.map(r => ({
        id: r.id,
        localId: r.localId,
        vendorId: r.vendorId || null,
        vendorName: r.vendorName || '',
        paymentAmount: Number(r.paymentAmount) || 0,
        isPaid: Boolean(r.isPaid),
        paidDate: r.paidDate || null,
        remarks: this.serializePaidPoWoMap(r),
        paidPoWoMap: r.paidPoWoMap || {}
      }));
      localStorage.setItem(this.pendingStorageKey, JSON.stringify(serializable));
    } catch (e) {}
  }

  loadPaymentPendingList(): void {
    this.loadingPending = true;
    this.http.get<{ success: boolean; data: any[] }>(this.pendingApiUrl).subscribe({
      next: (res) => {
        this.loadingPending = false;
        if (res.success && Array.isArray(res.data)) {
          this.pendingRows = res.data.map((item: any) => ({
            id: item.id,
            localId: `pend_${item.id}`,
            vendorId: item.vendorId || null,
            vendorName: item.vendorName || '',
            paymentAmount: Number(item.paymentAmount) || 0,
            isPaid: Boolean(item.isPaid),
            paidDate: item.paidDate || null,
            remarks: item.remarks || '',
            paidPoWoMap: this.parsePaidPoWoMap(item.remarks),
            expanded: false,
            visiblePoWoCount: 5
          }));
          this.savePendingToLocalStorage();
          this.syncAllPendingRowBalances();
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingPending = false;
        try {
          const cached = localStorage.getItem(this.pendingStorageKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              this.pendingRows = parsed.map((item: any, idx: number) => ({
                id: item.id,
                localId: item.localId || `pend_local_${idx}_${Date.now()}`,
                vendorId: item.vendorId || null,
                vendorName: item.vendorName || '',
                paymentAmount: Number(item.paymentAmount) || 0,
                isPaid: Boolean(item.isPaid),
                paidDate: item.paidDate || null,
                remarks: item.remarks || '',
                paidPoWoMap: item.paidPoWoMap || this.parsePaidPoWoMap(item.remarks),
                expanded: false,
                visiblePoWoCount: 5
              }));
            }
          }
        } catch (e) {}
        this.cdr.markForCheck();
      }
    });
  }

  onNewPendingVendorChange(vendorName: string): void {
    this.newPendingVendorName = vendorName || '';
    this.newPendingVendorLedgerDue = null;
    if (!vendorName) {
      this.newPendingPaymentAmount = null;
      this.cdr.markForCheck();
      return;
    }

    const found = this.vendorList.find(v => v.vendorName === vendorName);
    const creditDaysNum = this.parseCreditDaysNumber(found?.creditDays);

    // 1. Immediately compute summation from Client Expenses + Warehouse Expenses
    const expSummary = this.buildExpensesSummaryForVendor(vendorName, creditDaysNum);
    this.newPendingVendorLedgerDue = expSummary.totalSum;
    this.newPendingPaymentAmount = expSummary.totalSum;

    // 2. Also check Vendor Ledger PO/WOs in case there are additional direct PO/WO entries
    if (found && found.id) {
      this.loadingNewPendingVendorDue = true;
      this.cdr.markForCheck();
      this.vendorLedgerService.getVendorWithLedger(found.id).subscribe({
        next: (res) => {
          this.loadingNewPendingVendorDue = false;
          if (res.success && res.data) {
            const merged = this.mergeExpenseAndLedgerPoWos(vendorName, res.data, creditDaysNum);
            this.newPendingVendorLedgerDue = merged.totalSum;
            this.newPendingPaymentAmount = merged.totalSum;
          }
          this.cdr.markForCheck();
        },
        error: () => {
          this.loadingNewPendingVendorDue = false;
          this.cdr.markForCheck();
        }
      });
    }
    this.cdr.markForCheck();
  }

  private mergeExpenseAndLedgerPoWos(vendorName: string, ledgerData: any, creditDaysNum: number): { items: PendingPoWoDetail[]; totalSum: number } {
    const todayIso = new Date().toISOString().split('T')[0];
    const combined: PendingPoWoDetail[] = [];
    const seenKeys = new Set<string>();

    // 1. All Client Expenses & Warehouse Expenses from SiteExpenseLedger
    const expSummary = this.buildExpensesSummaryForVendor(vendorName, creditDaysNum);
    for (const it of expSummary.items) {
      const key = `${(it.poWoNo || '').toLowerCase()}|${it.amount}|${it.date}`;
      seenKeys.add(key);
      combined.push(it);
    }

    // 2. Synced expenses returned by vendor ledger API (if not already included)
    for (const exp of (ledgerData?.syncedExpenses || [])) {
      const expDate = (exp.expenseDate || exp.date || '').substring(0, 10);
      const poNo = (exp.referenceNo || '').trim() || `EXP-${exp.id}`;
      const invNo = (exp.invoiceNo || '').trim();
      const amt = Number(exp.amount) || 0;
      const key = `${poNo.toLowerCase()}|${amt}|${expDate}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const isWh = (exp.siteId || '').toUpperCase().includes('WAREHOUSE');
      const dueIso = this.computeDueDateIso(expDate, creditDaysNum);
      combined.push({
        key,
        date: expDate,
        poWoNo: poNo,
        invoiceNo: invNo,
        amount: amt,
        dueDate: dueIso,
        isOverdue: Boolean(dueIso && dueIso < todayIso),
        sourceLabel: isWh ? 'Warehouse' : (exp.siteId || 'Client')
      });
    }

    // 3. Direct VendorPoWo entries (deduplicated against expenses)
    for (const po of (ledgerData?.poWos || [])) {
      const poDate = (po.date || '').substring(0, 10);
      const poNo = (po.poWoNumber || '').trim() || `PO-${po.id}`;
      const invNo = (po.invoiceNo || '').trim();
      const amt = Number(po.orderValue) || 0;
      const exactKey = `${poNo.toLowerCase()}|${amt}|${poDate}`;
      const refAmtKey = combined.some(c => c.poWoNo.toLowerCase() === poNo.toLowerCase() && Math.abs(c.amount - amt) < 0.01);
      if (seenKeys.has(exactKey) || refAmtKey) continue;
      seenKeys.add(exactKey);

      const dueIso = this.computeDueDateIso(poDate, creditDaysNum);
      combined.push({
        key: exactKey,
        date: poDate,
        poWoNo: poNo,
        invoiceNo: invNo,
        amount: amt,
        dueDate: dueIso,
        isOverdue: Boolean(dueIso && dueIso < todayIso),
        sourceLabel: (po.clientName || '').toLowerCase().includes('warehouse') ? 'Warehouse' : 'PO/WO'
      });
    }

    // Sort by Date DESCENDING (newest first)
    combined.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const totalSum = parseFloat(combined.reduce((sum, item) => sum + (Number(item.amount) || 0), 0).toFixed(2));
    return { items: combined, totalSum };
  }

  pushSelectedVendorToPendingList(): void {
    const vName = (this.newPendingVendorName || '').trim();
    if (!vName) return;

    const found = this.vendorList.find(v => v.vendorName === vName);
    const newRow: PaymentPendingRow = {
      localId: 'pend_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      vendorId: found?.id || null,
      vendorName: vName,
      paymentAmount: Number(this.newPendingPaymentAmount) || 0,
      isPaid: false,
      paidDate: null,
      remarks: '',
      expanded: false,
      visiblePoWoCount: 5,
      vendorCreditDays: found?.creditDays || '',
      vendorDueToPay: this.newPendingVendorLedgerDue !== null ? this.newPendingVendorLedgerDue : undefined
    };

    this.pendingRows.push(newRow);
    this.savePendingToLocalStorage();
    this.persistPendingRow(newRow);

    // Reset quick-add inputs
    this.newPendingVendorName = '';
    this.newPendingPaymentAmount = null;
    this.newPendingVendorLedgerDue = null;
    this.cdr.markForCheck();
  }

  addPendingRow(): void {
    const newRow: PaymentPendingRow = {
      localId: 'pend_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      vendorId: null,
      vendorName: '',
      paymentAmount: 0,
      isPaid: false,
      remarks: '',
      expanded: false,
      visiblePoWoCount: 5
    };
    this.pendingRows.push(newRow);
    this.savePendingToLocalStorage();
    this.persistPendingRow(newRow);
    this.cdr.markForCheck();
  }

  onPendingVendorSelected(row: PaymentPendingRow, vendorName: string): void {
    row.vendorName = vendorName || '';
    const found = this.vendorList.find(v => v.vendorName === vendorName);
    row.vendorId = found?.id || null;
    row.poWos = undefined;
    row.visiblePoWoCount = 5;
    row.vendorCreditDays = found?.creditDays || '';

    if (vendorName) {
      const creditDaysNum = this.parseCreditDaysNumber(found?.creditDays);
      const expSummary = this.buildExpensesSummaryForVendor(vendorName, creditDaysNum);
      row.vendorDueToPay = expSummary.totalSum;
      row.paymentAmount = expSummary.totalSum;
      row.poWos = expSummary.items;
      this.fetchVendorPoWosForPendingRow(row, true);
    } else {
      row.vendorDueToPay = 0;
      row.paymentAmount = 0;
      this.persistPendingRow(row);
    }
    this.cdr.markForCheck();
  }

  onPendingPaidToggled(row: PaymentPendingRow, isPaid: boolean): void {
    row.isPaid = Boolean(isPaid);
    if (row.isPaid) {
      row.paidDate = row.paidDate || new Date().toISOString().split('T')[0];
    } else {
      row.paidDate = null;
    }
    this.persistPendingRow(row);
    this.cdr.markForCheck();
  }

  applyVendorDueToPendingRow(row: PaymentPendingRow): void {
    if (row.vendorDueToPay !== undefined) {
      row.paymentAmount = parseFloat(Number(row.vendorDueToPay).toFixed(2));
      this.persistPendingRow(row);
      this.cdr.markForCheck();
    }
  }

  persistPendingRow(row: PaymentPendingRow): void {
    this.savePendingToLocalStorage();
    const payload = {
      vendorId: row.vendorId || null,
      vendorName: row.vendorName || '',
      paymentAmount: Number(row.paymentAmount) || 0,
      isPaid: Boolean(row.isPaid),
      paidDate: row.isPaid ? (row.paidDate || new Date().toISOString().split('T')[0]) : null,
      remarks: this.serializePaidPoWoMap(row)
    };

    if (row.id) {
      this.http.put<{ success: boolean; data: any }>(`${this.pendingApiUrl}/${row.id}`, payload).subscribe({
        next: () => {
          this.flashSaved();
        },
        error: () => {
          this.savePendingToLocalStorage();
        }
      });
    } else {
      this.http.post<{ success: boolean; data: any }>(this.pendingApiUrl, payload).subscribe({
        next: (res) => {
          if (res.success && res.data?.id) {
            row.id = res.data.id;
            this.savePendingToLocalStorage();
          }
          this.flashSaved();
        },
        error: () => {
          this.savePendingToLocalStorage();
        }
      });
    }
  }

  deletePendingRow(row: PaymentPendingRow): void {
    if (!confirm(`Delete "${row.vendorName || 'this row'}" from Payment Pending List?`)) return;
    this.pendingRows = this.pendingRows.filter(r => r.localId !== row.localId);
    this.savePendingToLocalStorage();
    if (row.id) {
      this.http.delete(`${this.pendingApiUrl}/${row.id}`).subscribe({
        next: () => this.flashSaved(),
        error: () => {}
      });
    }
    this.cdr.markForCheck();
  }

  togglePendingVendorPoWos(row: PaymentPendingRow): void {
    if (!row.vendorName) return;
    row.expanded = !row.expanded;
    if (row.expanded) {
      row.visiblePoWoCount = 5;
      if (!row.poWos || row.vendorPayments === undefined) {
        this.fetchVendorPoWosForPendingRow(row);
      }
    }
    this.cdr.markForCheck();
  }

  private parseCreditDaysNumber(creditDays?: string): number {
    if (!creditDays) return 0;
    const match = String(creditDays).match(/(\d+)/);
    return match ? parseInt(match[1], 10) : 0;
  }

  private computeDueDateIso(baseDateStr: string, creditDaysNum: number): string {
    if (!baseDateStr) return '';
    const clean = String(baseDateStr).substring(0, 10);
    const d = new Date(clean + 'T00:00:00');
    if (isNaN(d.getTime())) return clean;
    if (creditDaysNum > 0) {
      d.setDate(d.getDate() + creditDaysNum);
    }
    return d.toISOString().split('T')[0];
  }

  formatPendingDate(dateStr?: string): string {
    if (!dateStr) return '—';
    const clean = String(dateStr).substring(0, 10);
    const parts = clean.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return clean;
  }

  private fetchVendorPoWosForPendingRow(row: PaymentPendingRow, autoUpdatePayment: boolean = false): void {
    let targetVendor = row.vendorId
      ? this.vendorList.find(v => v.id === row.vendorId)
      : this.vendorList.find(v => (v.vendorName || '').toLowerCase().trim() === (row.vendorName || '').toLowerCase().trim());

    const fallbackCreditDaysNum = this.parseCreditDaysNumber(targetVendor?.creditDays || row.vendorCreditDays);

    if (!targetVendor || !targetVendor.id) {
      const expOnly = this.buildExpensesSummaryForVendor(row.vendorName, fallbackCreditDaysNum);
      row.poWos = this.applyPaidStateToPoWos(row, expOnly.items);
      const unpaidOnly = row.poWos.filter(p => !p.isPaid).reduce((s, p) => s + (Number(p.amount) || 0), 0);
      row.vendorDueToPay = parseFloat(unpaidOnly.toFixed(2));
      if (autoUpdatePayment) {
        row.paymentAmount = row.vendorDueToPay;
        this.persistPendingRow(row);
      }
      row.loadingPoWos = false;
      this.cdr.markForCheck();
      return;
    }

    row.vendorId = targetVendor.id;
    row.loadingPoWos = true;
    this.cdr.markForCheck();

    this.vendorLedgerService.getVendorWithLedger(targetVendor.id).subscribe({
      next: (res) => {
        row.loadingPoWos = false;
        const creditStr = res.data?.vendor?.creditDays || targetVendor?.creditDays || '';
        const creditDaysNum = this.parseCreditDaysNumber(creditStr);
        row.vendorCreditDays = creditStr || (creditDaysNum > 0 ? `${creditDaysNum} Days` : '');

        const merged = this.mergeExpenseAndLedgerPoWos(row.vendorName, res.success ? res.data : null, creditDaysNum);
        row.poWos = this.applyPaidStateToPoWos(row, merged.items);
        row.visiblePoWoCount = 5;

        // Load Vendor Ledger payments and run FIFO auto-tick allocation
        const ledgerPayments: VendorPaymentModalRow[] = (res.success && Array.isArray(res.data?.payments))
          ? res.data.payments.map((vp: any) => ({
              id: vp.id,
              localId: `vp_${vp.id}`,
              date: (vp.date || '').substring(0, 10) || new Date().toISOString().split('T')[0],
              amount: Number(vp.amount) || 0,
              urnNumber: vp.urnNumber || '',
              isNew: false,
              isModified: false
            }))
          : [];
        row.vendorPayments = ledgerPayments;

        if (ledgerPayments.length > 0) {
          this.applyFifoPaymentAllocation(row);
        } else {
          row.totalLedgerPaid = 0;
          const totalSummation = row.poWos.reduce((s, p) => s + (Number(p.amount) || 0), 0);
          const paidMade = row.poWos.filter(p => p.isPaid).reduce((s, p) => s + (Number(p.amount) || 0), 0);
          row.vendorDueToPay = Math.max(0, parseFloat((totalSummation - paidMade).toFixed(2)));
        }

        if (autoUpdatePayment || Math.abs((Number(row.paymentAmount) || 0) - (row.vendorDueToPay || 0)) > 0.01) {
          row.paymentAmount = row.vendorDueToPay || 0;
          this.persistPendingRow(row);
        }
        this.cdr.markForCheck();
      },
      error: () => {
        row.loadingPoWos = false;
        const expOnly = this.buildExpensesSummaryForVendor(row.vendorName, fallbackCreditDaysNum);
        row.poWos = this.applyPaidStateToPoWos(row, expOnly.items);
        const unpaidSum = row.poWos.filter(p => !p.isPaid).reduce((s, p) => s + (Number(p.amount) || 0), 0);
        row.vendorDueToPay = parseFloat(unpaidSum.toFixed(2));
        if (autoUpdatePayment) {
          row.paymentAmount = row.vendorDueToPay;
          this.persistPendingRow(row);
        }
        this.cdr.markForCheck();
      }
    });
  }

  // =========================================================================
  // VENDOR PAYMENT POPUP MODAL & FIFO AUTO-TICK ALLOCATION -> VENDOR LEDGER
  // =========================================================================

  /**
   * FIFO Payment Allocation:
   * Example: 2 bills (60k oldest, 40k newer). Paid 70k -> automatically ticks 60k,
   * leaves 40k pending (with 10k partial). Once next 30k is paid (total 100k) -> ticks 40k too!
   */
  applyFifoPaymentAllocation(row: PaymentPendingRow): void {
    const payments = (row.vendorPayments || []).filter(p => (Number(p.amount) || 0) > 0);
    const sortedPayments = [...payments].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const totalPaid = parseFloat(sortedPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0).toFixed(2));
    row.totalLedgerPaid = totalPaid;

    const poWos = row.poWos || [];
    const totalBills = parseFloat(poWos.reduce((s, po) => s + (Number(po.amount) || 0), 0).toFixed(2));

    // Sort PO/WOs chronologically (oldest first) for FIFO settlement
    const fifoOrder = [...poWos].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    // Helper to find the date of the payment from the popup that settled this PO/WO
    const findSettlingDate = (cumulativeTarget: number): string | null => {
      let running = 0;
      for (const pm of sortedPayments) {
        running += Number(pm.amount) || 0;
        if (running + 0.005 >= cumulativeTarget) {
          return pm.date ? pm.date.substring(0, 10) : null;
        }
      }
      const lastDate = sortedPayments[sortedPayments.length - 1]?.date;
      return lastDate ? lastDate.substring(0, 10) : null;
    };

    let remainingPaid = totalPaid;
    let cumulativeBillTarget = 0;
    row.paidPoWoMap = {};

    for (const po of fifoOrder) {
      const billAmt = Number(po.amount) || 0;
      if (billAmt <= 0) {
        po.isPaid = false;
        po.paidDate = null;
        po.partialPaidAmount = 0;
        continue;
      }

      if (remainingPaid + 0.005 >= billAmt) {
        cumulativeBillTarget += billAmt;
        const settledDate = findSettlingDate(cumulativeBillTarget);
        po.isPaid = true;
        po.paidDate = settledDate;
        po.partialPaidAmount = 0;
        remainingPaid = Math.max(0, parseFloat((remainingPaid - billAmt).toFixed(2)));
        row.paidPoWoMap[po.key] = { isPaid: true, paidDate: settledDate, amount: billAmt };
      } else {
        po.isPaid = false;
        po.paidDate = null;
        po.partialPaidAmount = remainingPaid > 0 ? parseFloat(remainingPaid.toFixed(2)) : 0;
        remainingPaid = 0;
      }
    }

    const pendingBalance = Math.max(0, parseFloat((totalBills - totalPaid).toFixed(2)));
    row.vendorDueToPay = pendingBalance;
    row.paymentAmount = pendingBalance;
    row.isPaid = poWos.length > 0 && poWos.every(p => Boolean(p.isPaid));
    row.remarks = this.serializePaidPoWoMap(row);
  }

  openVendorPaymentModal(row: PaymentPendingRow): void {
    this.activePaymentModalRow = row;
    this.deletedVendorPaymentIds = [];
    this.savingVendorPayments = false;

    // Resolve vendorId if missing
    if (!row.vendorId && row.vendorName) {
      const found = this.vendorList.find(v => (v.vendorName || '').toLowerCase().trim() === row.vendorName.toLowerCase().trim());
      if (found?.id) row.vendorId = found.id;
    }

    const populateModalRows = (paymentsList: VendorPaymentModalRow[]) => {
      const cloned = paymentsList.map(p => ({ ...p }));
      if (cloned.length === 0) {
        cloned.push({
          localId: 'vpm_' + Date.now(),
          date: new Date().toISOString().split('T')[0],
          amount: 0,
          urnNumber: '',
          isNew: true,
          isModified: true
        });
      }
      this.vendorPaymentModalRows = cloned;
      this.isVendorPaymentModalOpen = true;
      this.cdr.markForCheck();
    };

    // Always fetch latest payments from Vendor Ledger so saved payments & UTRs are shown
    if (row.vendorId) {
      this.isVendorPaymentModalOpen = true;
      this.vendorPaymentModalRows = (row.vendorPayments || []).map(p => ({ ...p }));
      this.cdr.markForCheck();

      this.vendorLedgerService.getVendorWithLedger(row.vendorId).subscribe({
        next: (res) => {
          const fresh: VendorPaymentModalRow[] = (res.success && Array.isArray(res.data?.payments))
            ? res.data.payments.map((vp: any) => ({
                id: vp.id,
                localId: `vp_${vp.id}`,
                date: (vp.date || '').substring(0, 10) || new Date().toISOString().split('T')[0],
                amount: Number(vp.amount) || 0,
                urnNumber: vp.urnNumber || '',
                isNew: false,
                isModified: false
              }))
            : [];
          row.vendorPayments = fresh;
          this.applyFifoPaymentAllocation(row);
          populateModalRows(fresh);
        },
        error: () => {
          populateModalRows(row.vendorPayments || []);
        }
      });
    } else {
      populateModalRows(row.vendorPayments || []);
    }
  }

  closeVendorPaymentModal(): void {
    this.isVendorPaymentModalOpen = false;
    this.activePaymentModalRow = null;
    this.vendorPaymentModalRows = [];
    this.deletedVendorPaymentIds = [];
    this.savingVendorPayments = false;
    this.cdr.markForCheck();
  }

  addVendorPaymentModalRow(): void {
    this.vendorPaymentModalRows.push({
      localId: 'vpm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      date: new Date().toISOString().split('T')[0],
      amount: 0,
      urnNumber: '',
      isNew: true,
      isModified: true
    });
    this.cdr.markForCheck();
  }

  deleteVendorPaymentModalRow(index: number): void {
    const target = this.vendorPaymentModalRows[index];
    if (target && target.id) {
      this.deletedVendorPaymentIds.push(target.id);
    }
    this.vendorPaymentModalRows.splice(index, 1);
    this.cdr.markForCheck();
  }

  get modalTotalBillsAmount(): number {
    const poWos = this.activePaymentModalRow?.poWos || [];
    return parseFloat(poWos.reduce((s, p) => s + (Number(p.amount) || 0), 0).toFixed(2));
  }

  get modalTotalPaidAmount(): number {
    return parseFloat(
      this.vendorPaymentModalRows.reduce((s, pm) => s + (Number(pm.amount) || 0), 0).toFixed(2)
    );
  }

  get modalRemainingPendingAmount(): number {
    return Math.max(0, parseFloat((this.modalTotalBillsAmount - this.modalTotalPaidAmount).toFixed(2)));
  }

  async saveVendorPaymentModal(): Promise<void> {
    if (!this.activePaymentModalRow) return;
    const row = this.activePaymentModalRow;

    // Resolve vendorId from vendorList if missing
    if (!row.vendorId && row.vendorName) {
      const found = this.vendorList.find(v => (v.vendorName || '').toLowerCase().trim() === row.vendorName.toLowerCase().trim());
      if (found?.id) row.vendorId = found.id;
    }

    this.savingVendorPayments = true;
    this.cdr.markForCheck();

    try {
      const vendorId = row.vendorId;
      const updatedRows: VendorPaymentModalRow[] = [];

      if (vendorId) {
        // 1. Delete removed payments from Vendor Ledger
        for (const delId of this.deletedVendorPaymentIds) {
          try {
            await lastValueFrom(this.vendorLedgerService.deletePayment(vendorId, delId));
          } catch (e) {
            console.warn('Error deleting vendor payment:', e);
          }
        }

        // 2. Create new or update modified payments in Vendor Ledger
        for (const pm of this.vendorPaymentModalRows) {
          const amt = Number(pm.amount) || 0;
          if (amt <= 0 && !pm.id) continue;

          if (!pm.id) {
            const res = await lastValueFrom(
              this.vendorLedgerService.createPayment(vendorId, {
                vendorName: row.vendorName,
                date: pm.date || new Date().toISOString().split('T')[0],
                amount: amt,
                urnNumber: (pm.urnNumber || '').trim(),
                paymentMode: 'Bank Transfer / NEFT',
                remarks: 'Recorded from Payment Pending List'
              })
            );
            updatedRows.push({
              id: res?.data?.id,
              localId: `vp_${res?.data?.id || Date.now()}`,
              date: pm.date || new Date().toISOString().split('T')[0],
              amount: amt,
              urnNumber: (pm.urnNumber || '').trim(),
              isNew: false,
              isModified: false
            });
          } else if (pm.isModified) {
            await lastValueFrom(
              this.vendorLedgerService.updatePayment(vendorId, pm.id, {
                vendorName: row.vendorName,
                date: pm.date || new Date().toISOString().split('T')[0],
                amount: amt,
                urnNumber: (pm.urnNumber || '').trim()
              })
            );
            updatedRows.push({
              ...pm,
              amount: amt,
              urnNumber: (pm.urnNumber || '').trim(),
              isNew: false,
              isModified: false
            });
          } else {
            updatedRows.push({ ...pm });
          }
        }
      } else {
        // Fallback if vendorId not found
        for (const pm of this.vendorPaymentModalRows) {
          if ((Number(pm.amount) || 0) > 0) {
            updatedRows.push({ ...pm, amount: Number(pm.amount) || 0, isNew: false, isModified: false });
          }
        }
      }

      row.vendorPayments = updatedRows;
      this.applyFifoPaymentAllocation(row);
      this.persistPendingRow(row);
      this.closeVendorPaymentModal();
      this.flashSaved();
    } catch (err) {
      console.error('Error saving vendor payments:', err);
      this.savingVendorPayments = false;
      alert('Failed to save some payments to Vendor Ledger. Please check server connection.');
      this.cdr.markForCheck();
    }
  }

  getVisiblePoWos(row: PaymentPendingRow): PendingPoWoDetail[] {
    if (!row.poWos || row.poWos.length === 0) return [];
    const limit = row.visiblePoWoCount || 5;
    return row.poWos.slice(0, limit);
  }

  showMorePoWos(row: PaymentPendingRow): void {
    row.visiblePoWoCount = (row.visiblePoWoCount || 5) + 5;
    this.cdr.markForCheck();
  }

  private isRowFullyPaid(r: PaymentPendingRow): boolean {
    const pendingAmt = Number(r.paymentAmount) || 0;
    const hasPaidSomething = Boolean(r.isPaid) || (Number(r.totalLedgerPaid) || 0) > 0;
    return pendingAmt <= 0.005 && hasPaidSomething;
  }

  get filteredPendingRows(): PaymentPendingRow[] {
    return this.pendingRows.filter(r => {
      const fullyPaid = this.isRowFullyPaid(r);
      if (this.pendingStatusFilter === 'PENDING' && fullyPaid) return false;
      if (this.pendingStatusFilter === 'PAID' && !fullyPaid) return false;
      if (this.pendingSearchQuery.trim()) {
        const q = this.pendingSearchQuery.toLowerCase().trim();
        if (!(r.vendorName || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }

  get unpaidPendingCount(): number {
    return this.pendingRows.filter(r => !this.isRowFullyPaid(r)).length;
  }

  get paidPendingCount(): number {
    return this.pendingRows.filter(r => this.isRowFullyPaid(r)).length;
  }

  get totalPendingUnpaidAmount(): number {
    return this.pendingRows.reduce((sum, r) => sum + (Number(r.paymentAmount) || 0), 0);
  }

  get totalPendingPaidAmount(): number {
    let total = 0;
    for (const r of this.pendingRows) {
      if (r.totalLedgerPaid !== undefined && r.totalLedgerPaid > 0) {
        total += Number(r.totalLedgerPaid) || 0;
      } else if (r.poWos && r.poWos.length > 0) {
        total += r.poWos.filter(p => p.isPaid).reduce((s, p) => s + (Number(p.amount) || 0), 0);
      } else if (r.paidPoWoMap) {
        for (const [k, v] of Object.entries(r.paidPoWoMap)) {
          if (v && v.isPaid) {
            if (v.amount !== undefined) {
              total += Number(v.amount) || 0;
            } else {
              const parts = k.split('|');
              if (parts.length >= 2) total += Number(parts[1]) || 0;
            }
          }
        }
      }
    }
    return parseFloat(total.toFixed(2));
  }

  get totalPendingAllAmount(): number {
    let total = 0;
    for (const r of this.pendingRows) {
      if (r.poWos && r.poWos.length > 0) {
        total += r.poWos.reduce((s, po) => s + (Number(po.amount) || 0), 0);
      } else {
        total += (Number(r.paymentAmount) || 0) + (Number(r.totalLedgerPaid) || 0);
      }
    }
    return parseFloat(total.toFixed(2));
  }

  // Export Payment Pending List to Excel (.xlsx)
  exportPendingToExcel(): void {
    const list = this.filteredPendingRows;
    if (list.length === 0) {
      alert('No payment pending rows to export.');
      return;
    }

    const data = list.map((r, idx) => ({
      'S.NO': idx + 1,
      'Vendor Name': r.vendorName || 'N/A',
      'Payment (₹)': Number(r.paymentAmount) || 0,
      'Payment Made': r.isPaid ? `Paid [${this.formatPendingDate(r.paidDate || '')}]` : 'Pending'
    }));

    data.push({
      'S.NO': 'PENDING TOTAL' as any,
      'Vendor Name': `${list.filter(r => !r.isPaid).length} Vendor(s)`,
      'Payment (₹)': list.filter(r => !r.isPaid).reduce((s, r) => s + (Number(r.paymentAmount) || 0), 0),
      'Payment Made': 'Pending'
    });

    data.push({
      'S.NO': 'PAID TOTAL' as any,
      'Vendor Name': `${list.filter(r => r.isPaid).length} Vendor(s)`,
      'Payment (₹)': list.filter(r => r.isPaid).reduce((s, r) => s + (Number(r.paymentAmount) || 0), 0),
      'Payment Made': 'Paid'
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Payment_Pending_List');
    XLSX.writeFile(wb, `Payment_Pending_List_${new Date().toISOString().split('T')[0]}.xlsx`);
  }

  // Export Payment Pending List to PDF (with Sathlokhar Letterhead)
  exportPendingToPdf(): void {
    const list = this.filteredPendingRows;
    if (list.length === 0) {
      alert('No payment pending rows to export.');
      return;
    }

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = 210;
    const pageH = 297;
    const margin = 10;
    const contentW = pageW - margin * 2;
    const headerH = 35;
    const footerH = 28;
    const footerTopY = pageH - footerH;

    const addLetterhead = () => {
      try { doc.addImage(SATHLOKHAR_HEADER_BASE64, 'PNG', 0, 0, pageW, headerH); } catch (e) {}
      try { doc.addImage(SATHLOKHAR_FOOTER_BASE64, 'PNG', 0, footerTopY, pageW, footerH); } catch (e) {}
    };

    addLetterhead();
    let y = headerH + 3;

    doc.setDrawColor(0, 0, 0);
    doc.setFillColor(254, 249, 195);
    doc.rect(margin, y, contentW, 11, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('VENDOR PAYMENT PENDING LIST', pageW / 2, y + 5.5, { align: 'center' });
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated Date: ${this.formatPendingDate(new Date().toISOString().split('T')[0])}  |  Total Vendors: ${list.length}`, pageW / 2, y + 9.5, { align: 'center' });
    y += 13;

    const pendingTotal = list.filter(r => !r.isPaid).reduce((s, r) => s + (Number(r.paymentAmount) || 0), 0);
    const paidTotal = list.filter(r => r.isPaid).reduce((s, r) => s + (Number(r.paymentAmount) || 0), 0);

    const bodyRows: any[] = list.map((r, idx) => [
      idx + 1,
      r.vendorName || '-',
      (Number(r.paymentAmount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      r.isPaid ? `Paid [${this.formatPendingDate(r.paidDate || '')}]` : 'Pending'
    ]);

    bodyRows.push([
      '',
      'TOTAL PENDING PAYMENT :',
      pendingTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      'Pending'
    ]);
    bodyRows.push([
      '',
      'TOTAL PAYMENTS MADE :',
      paidTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      'Paid'
    ]);

    autoTable(doc, {
      startY: y,
      margin: { top: headerH + 3, bottom: footerH + 3, left: margin, right: margin },
      tableWidth: contentW,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 2.8, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.25, valign: 'middle' },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize: 8.5 },
      head: [['S.NO', 'Vendor Name', 'Payment (INR)', 'Payment Made']],
      body: bodyRows,
      columnStyles: {
        0: { cellWidth: 16, halign: 'center' },
        1: { cellWidth: 92, fontStyle: 'bold' },
        2: { cellWidth: 42, halign: 'right', fontStyle: 'bold' },
        3: { cellWidth: 40, halign: 'center', fontStyle: 'bold' }
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body') {
          if (hookData.row.index === bodyRows.length - 2) {
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.fillColor = [254, 249, 195];
            hookData.cell.styles.textColor = [133, 77, 14];
          } else if (hookData.row.index === bodyRows.length - 1) {
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.fillColor = [220, 252, 231];
            hookData.cell.styles.textColor = [21, 128, 61];
          } else if (hookData.column.index === 3) {
            if (String(hookData.cell.raw || '').startsWith('Paid')) {
              hookData.cell.styles.textColor = [21, 128, 61];
            } else {
              hookData.cell.styles.textColor = [180, 83, 9];
            }
          }
        }
      },
      didDrawPage: () => {
        addLetterhead();
      }
    });

    const finalY = (doc as any).lastAutoTable.finalY + 5;
    if (finalY + 10 < footerTopY) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(0, 0, 0);
      doc.text(`Pending Amount in Words: ${this.amountInWords(pendingTotal)}`, margin, finalY);
    }

    doc.save(`Payment_Pending_List_${new Date().toISOString().split('T')[0]}.pdf`);
  }

  // Helper: Amount to Words
  amountInWords(num: number): string {
    const val = Math.round(Number(num) || 0);
    if (val === 0) return 'Rupees Zero Only';

    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
      'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    const inWords = (n: number): string => {
      if (n < 20) return a[n];
      if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : '');
      if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' and ' + inWords(n % 100) : '');
      if (n < 100000) return inWords(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 !== 0 ? ' ' + inWords(n % 1000) : '');
      if (n < 10000000) return inWords(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 !== 0 ? ' ' + inWords(n % 100000) : '');
      return inWords(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 !== 0 ? ' ' + inWords(n % 10000000) : '');
    };

    return 'Rupees ' + inWords(val) + ' Only';
  }
}
