import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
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

@Component({
  selector: 'app-vendor-payment',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="vendor-payment-page p-3 p-md-4">
      <!-- Top Title & Action Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <div class="d-flex align-items-center gap-2">
            <span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1 rounded-2 fw-bold" style="font-size: 0.75rem;">
              BILLING &bull; VENDOR QUOTATION
            </span>
            <span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 rounded-2" *ngIf="savedNotice">
              <i class="bi bi-check2-circle"></i> Saved
            </span>
          </div>
          <h4 class="fw-bold text-dark mt-1 mb-0 d-flex align-items-center gap-2">
            <i class="bi bi-cash-stack text-danger"></i> Vendor Payment Quotation
          </h4>
          <p class="text-muted small mb-0">
            Quote payments for the Accounts Department linked to Vendor Ledger &amp; Client Receipts (SP Numbers).
          </p>
        </div>

        <!-- Action Buttons -->
        <div class="d-flex flex-wrap align-items-center gap-2">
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
            <i class="bi bi-cloud-arrow-up-fill"></i> {{ saving ? 'Saving...' : 'Save Quote' }}
          </button>
        </div>
      </div>

      <!-- Info KPI Banner -->
      <div class="row g-3 mb-4">
        <div class="col-sm-6 col-xl-3">
          <div class="kpi-card p-3 rounded-3 bg-white border shadow-xs d-flex align-items-center gap-3">
            <div class="kpi-icon-box bg-primary-subtle text-primary rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
              <i class="bi bi-shop fs-5"></i>
            </div>
            <div>
              <div class="text-muted small fw-semibold">Quoted Vendors</div>
              <h5 class="fw-bold mb-0 text-dark">{{ rows.length }}</h5>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="kpi-card p-3 rounded-3 bg-white border shadow-xs d-flex align-items-center gap-3">
            <div class="kpi-icon-box bg-info-subtle text-info rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
              <i class="bi bi-people-fill fs-5"></i>
            </div>
            <div>
              <div class="text-muted small fw-semibold">Selected Clients</div>
              <h5 class="fw-bold mb-0 text-dark">{{ totalClientsCount }}</h5>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="kpi-card p-3 rounded-3 bg-white border shadow-xs d-flex align-items-center gap-3">
            <div class="kpi-icon-box bg-secondary-subtle text-secondary rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
              <i class="bi bi-wallet2 fs-5"></i>
            </div>
            <div>
              <div class="text-muted small fw-semibold">Total Client Receipts</div>
              <h5 class="fw-bold mb-0 text-secondary">₹ {{ grandTotalClientPayments | number:'1.2-2' }}</h5>
            </div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="kpi-card p-3 rounded-3 bg-danger-subtle border border-danger-subtle shadow-xs d-flex align-items-center gap-3">
            <div class="kpi-icon-box bg-danger text-white rounded-3 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;">
              <i class="bi bi-check2-all fs-5"></i>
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
                     placeholder="Search vendor or client..."
                     [(ngModel)]="searchQuery">
            </div>
            <div class="d-flex align-items-center gap-1.5 text-muted small">
              <span class="fw-semibold">Quote Date:</span>
              <input type="date" class="form-control form-control-sm font-mono" [(ngModel)]="quoteCommonDate" (change)="applyDateToAllRows()">
            </div>
          </div>

          <div class="d-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm btn-light border text-muted shadow-none" (click)="resetSampleRows()" title="Load Sample Data">
              <i class="bi bi-arrow-counterclockwise"></i> Reset / Sample
            </button>
            <button type="button" class="btn btn-sm btn-outline-danger shadow-none" (click)="clearAllRows()" title="Remove All Rows">
              <i class="bi bi-trash"></i> Clear All
            </button>
          </div>
        </div>
      </div>

      <!-- Main Vendor Payment Quotation Table -->
      <div class="card border-0 shadow-sm rounded-4 overflow-hidden bg-white mb-4">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0 vp-table">
            <thead class="table-dark text-white">
              <tr style="font-size: 0.82rem;">
                <th style="width: 45px;" class="text-center">#</th>
                <th style="width: 130px;">Date</th>
                <th style="width: 220px;">Vendor Name (Vendor Ledger)</th>
                <th style="min-width: 320px;">Client Name (SP Number &amp; Receipts)</th>
                <th style="width: 170px;" class="text-end">Client Payments (₹)</th>
                <th style="width: 190px;" class="text-end bg-danger bg-opacity-75">Amount to be paid (₹)</th>
                <th style="width: 160px;">Remarks</th>
                <th style="width: 75px;" class="text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngIf="filteredRows.length === 0">
                <td colspan="8" class="text-center py-5 text-muted">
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
                         title="Pick Payment Quote Date">
                </td>

                <!-- Vendor Name (Loaded from Vendor Ledger) -->
                <td>
                  <div class="d-flex flex-column gap-1">
                    <select class="form-select form-select-sm fw-semibold text-dark border-slate"
                            [(ngModel)]="row.vendorName"
                            (ngModelChange)="onVendorSelected(row, $event)">
                      <option value="">-- Choose Vendor --</option>
                      <option *ngFor="let v of vendorList" [value]="v.vendorName">
                        {{ v.vendorName }}
                      </option>
                      <option value="__custom__">+ Enter Custom Vendor...</option>
                    </select>
                    <!-- Custom input if vendor typed manually -->
                    <input *ngIf="row.vendorName === '__custom__' || isCustomVendor(row.vendorName)"
                           type="text"
                           class="form-control form-control-sm mt-1"
                           placeholder="Type Vendor Name..."
                           [(ngModel)]="row.vendorName"
                           (ngModelChange)="onCustomVendorTyped(row)">
                  </div>
                </td>

                <!-- Multiple Clients with SP Number & Cancel Option -->
                <td>
                  <div class="d-flex flex-column gap-1.5">
                    <!-- Dropdown to choose Client with SP Number -->
                    <div class="d-flex align-items-center gap-1">
                      <select #clientSelect
                              class="form-select form-select-sm client-select-dropdown border-slate"
                              (change)="onClientDropdownChosen(row, clientSelect)">
                        <option value="">+ Add Client (with SP Number)...</option>
                        <option *ngFor="let cp of clientPaymentOptions" [value]="cp.key">
                          {{ cp.clientName }} ({{ cp.siteId }}) &bull; ₹{{ cp.amount | number:'1.2-2' }}
                        </option>
                      </select>
                    </div>

                    <!-- Selected Clients Chips with Cancel Button -->
                    <div class="client-chips-container d-flex flex-wrap gap-1.5 mt-1" *ngIf="row.selectedClients.length > 0">
                      <div *ngFor="let c of row.selectedClients; let cIdx = index"
                           class="client-chip d-inline-flex align-items-center gap-1.5 px-2 py-1 rounded-2 shadow-xs bg-light border border-primary-subtle text-dark"
                           style="font-size: 0.76rem;">
                        <span class="badge bg-primary text-white font-mono px-1.5 py-0.5 rounded-1" style="font-size: 0.68rem;">
                          {{ c.siteId || 'SP' }}
                        </span>
                        <span class="fw-bold text-dark text-truncate" style="max-width: 140px;" [title]="c.clientName">
                          {{ c.clientName }}
                        </span>
                        <span class="text-success font-mono fw-bold">
                          ₹{{ c.paymentAmount | number:'1.2-2' }}
                        </span>
                        <!-- Cancel Button (as requested by user) -->
                        <button type="button"
                                class="btn-close-chip btn border-0 p-0 d-inline-flex align-items-center justify-content-center text-danger"
                                (click)="removeClientFromRow(row, cIdx)"
                                title="Cancel / Remove this Client">
                          <i class="bi bi-x-circle-fill"></i>
                        </button>
                      </div>
                    </div>

                    <div *ngIf="row.selectedClients.length === 0" class="small text-muted fst-italic">
                      No clients chosen. Pick a client above to link receipt.
                    </div>
                  </div>
                </td>

                <!-- Client Payments -->
                <td class="text-end">
                  <div class="d-flex flex-column align-items-end">
                    <input type="number"
                           class="form-control form-control-sm text-end font-mono border-slate fw-semibold text-secondary"
                           [(ngModel)]="row.clientPaymentsAmount"
                           (ngModelChange)="onClientPaymentAmountEdited(row)"
                           placeholder="0.00">
                    <small class="text-muted mt-0.5" style="font-size: 0.68rem;" *ngIf="row.selectedClients.length > 1">
                      Sum of {{ row.selectedClients.length }} clients
                    </small>
                  </div>
                </td>

                <!-- Amount to be Paid (Defaulted to sum of client payments, fully editable by user) -->
                <td class="text-end bg-danger bg-opacity-10">
                  <div class="d-flex flex-column align-items-end">
                    <div class="input-group input-group-sm">
                      <span class="input-group-text bg-white border-danger border-opacity-25 text-danger fw-bold">₹</span>
                      <input type="number"
                             class="form-control form-control-sm text-end font-mono fw-bold text-danger border-danger border-opacity-50"
                             [(ngModel)]="row.amountToBePaid"
                             (ngModelChange)="onAmountToBePaidManuallyEdited(row)"
                             placeholder="0.00">
                    </div>
                    <div class="d-flex align-items-center gap-1 mt-1">
                      <span class="badge bg-warning text-dark px-1.5 py-0.5" style="font-size: 0.64rem;" *ngIf="row.isManuallyOverridden">
                        Manually Edited
                      </span>
                      <button *ngIf="row.isManuallyOverridden"
                              type="button"
                              class="btn btn-link btn-xs p-0 text-decoration-none text-primary fw-semibold"
                              style="font-size: 0.68rem;"
                              (click)="resetAmountToDefault(row)"
                              title="Reset back to sum of client payments">
                        ↺ Reset to Sum
                      </button>
                    </div>
                  </div>
                </td>

                <!-- Remarks -->
                <td>
                  <input type="text"
                         class="form-control form-control-sm border-slate"
                         placeholder="Quote notes..."
                         [(ngModel)]="row.remarks">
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
                <td colspan="4" class="text-end fw-bold py-3 text-dark">
                  GRAND TOTAL QUOTATION :
                </td>
                <td class="text-end fw-bold py-3 text-secondary font-mono">
                  ₹ {{ grandTotalClientPayments | number:'1.2-2' }}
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

      <!-- Bottom Card: Quotation Letterhead Preview & Signatures for Accounts Department -->
      <div class="card border-0 shadow-sm rounded-4 bg-white p-4">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 border-bottom pb-2">
          <h6 class="fw-bold text-dark mb-0 d-flex align-items-center gap-2">
            <i class="bi bi-file-earmark-check-fill text-success"></i> Accounts Department Approval Details
          </h6>
          <span class="text-muted small">These will appear on the extracted Letterhead PDF quotation.</span>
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
  `]
})
export class VendorPaymentComponent implements OnInit {
  private http = inject(HttpClient);
  private vendorLedgerService = inject(VendorLedgerService);
  private projectService = inject(ProjectService);
  private cdr = inject(ChangeDetectorRef);

  private apiUrl = 'http://localhost:2000/api/billing/vendor-payments';
  private storageKey = 'solar_vendor_payment_quotes_v1';

  vendorList: (OfficeVendor & { description?: string })[] = [];
  clientPaymentOptions: { key: string; clientName: string; siteId: string; amount: number }[] = [];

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
    this.loadSavedOrSampleRows();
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

  // Load existing or sample rows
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

    // Fallback sample data matching user's workflow
    this.resetSampleRows();
  }

  resetSampleRows(): void {
    const today = new Date().toISOString().split('T')[0];
    this.rows = [
      {
        id: 'row_' + Date.now() + '_1',
        date: today,
        vendorName: 'DAHANUKAR',
        selectedClients: [
          { id: 'c1', clientName: 'Residential Sites', siteId: 'SP-001', paymentAmount: 15642 }
        ],
        clientPaymentsAmount: 15642,
        amountToBePaid: 15642,
        isManuallyOverridden: false,
        remarks: 'TPS rail & mid/end clips supply'
      },
      {
        id: 'row_' + Date.now() + '_2',
        date: today,
        vendorName: 'VRM Structures',
        selectedClients: [
          { id: 'c2', clientName: 'Residential Sites', siteId: 'SP-001', paymentAmount: 33000 },
          { id: 'c3', clientName: 'Shri Ram Rooftop', siteId: 'SP-088', paymentAmount: 22000 }
        ],
        clientPaymentsAmount: 55000,
        amountToBePaid: 55000,
        isManuallyOverridden: false,
        remarks: '125mm Height 300mm length, clamps & bolts'
      },
      {
        id: 'row_' + Date.now() + '_3',
        date: today,
        vendorName: 'Delhivery Freight Logistics',
        selectedClients: [
          { id: 'c4', clientName: 'Residential Sites', siteId: 'SP-001', paymentAmount: 1050 }
        ],
        clientPaymentsAmount: 1050,
        amountToBePaid: 1050,
        isManuallyOverridden: false,
        remarks: 'Transportation freight charges'
      }
    ];
    this.cdr.markForCheck();
  }

  addRow(): void {
    const today = this.quoteCommonDate || new Date().toISOString().split('T')[0];
    this.rows.push({
      id: 'row_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      date: today,
      vendorName: '',
      selectedClients: [],
      clientPaymentsAmount: 0,
      amountToBePaid: 0,
      isManuallyOverridden: false,
      remarks: ''
    });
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
      title: 'Vendor Payment Quotation for Accounts Department',
      items: this.rows,
      totalAmountToBePaid: this.grandTotalAmountToBePaid,
      totalClientPayments: this.grandTotalClientPayments,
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
      const clientsStr = r.selectedClients
        .map(c => `${c.clientName} (${c.siteId}): ₹${c.paymentAmount}`)
        .join('; ');

      return {
        'S.No': idx + 1,
        'Date': r.date,
        'Vendor Name': r.vendorName || 'N/A',
        'Client Name (SP Number)': clientsStr || 'N/A',
        'Client Payments (₹)': Number(r.clientPaymentsAmount) || 0,
        'Amount to be paid (₹)': Number(r.amountToBePaid) || 0,
        'Remarks': r.remarks || ''
      };
    });

    // Append grand total row
    data.push({
      'S.No': 'TOTAL' as any,
      'Date': '',
      'Vendor Name': '',
      'Client Name (SP Number)': `Total ${this.totalClientsCount} clients linked`,
      'Client Payments (₹)': this.grandTotalClientPayments,
      'Amount to be paid (₹)': this.grandTotalAmountToBePaid,
      'Remarks': `Quoted for Accounts Department`
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Vendor_Payments');
    XLSX.writeFile(wb, `Vendor_Payment_Quotation_${new Date().toISOString().split('T')[0]}.xlsx`);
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
    doc.text('VENDOR PAYMENT QUOTATION — ACCOUNTS DEPARTMENT', pageW / 2, y + 5.5, { align: 'center' });
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`Payment Quote Date: ${this.quoteCommonDate || new Date().toISOString().split('T')[0]}  |  Ref: VPQ-${Date.now().toString().slice(-6)}`, pageW / 2, y + 9.5, { align: 'center' });
    y += 13;

    // Build Table Body
    const bodyRows = this.rows.map((r, idx) => {
      const clientsDesc = r.selectedClients.length > 0
        ? r.selectedClients.map(c => `${c.clientName} (${c.siteId || 'SP'})\n${(Number(c.paymentAmount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`).join('\n\n')
        : '-';

      return [
        idx + 1,
        r.date || '',
        r.vendorName || '-',
        clientsDesc,
        (Number(r.clientPaymentsAmount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        (Number(r.amountToBePaid) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
        r.remarks || '-'
      ];
    });

    // Grand Total Row
    bodyRows.push([
      '',
      '',
      'TOTAL AMOUNT TO BE PAID :',
      `Linked ${this.totalClientsCount} Client Projects`,
      (Number(this.grandTotalClientPayments) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      (Number(this.grandTotalAmountToBePaid) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 }),
      ''
    ]);

    autoTable(doc, {
      startY: y,
      margin: { top: headerH + 3, bottom: footerH + 3, left: margin, right: margin },
      tableWidth: contentW,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [0, 0, 0], lineColor: [0, 0, 0], lineWidth: 0.25, valign: 'middle' },
      headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize: 7.5 },
      head: [
        ['S.No', 'Date', 'Vendor Name', 'Client Name (SP Number)', 'Client Payments (INR)', 'Amount to be paid (INR)', 'Remarks']
      ],
      body: bodyRows,
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 20, halign: 'center' },
        2: { cellWidth: 38, fontStyle: 'bold' },
        3: { cellWidth: 47 },
        4: { cellWidth: 26, halign: 'right' },
        5: { cellWidth: 27, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 22 }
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

    doc.save(`Vendor_Payment_Quotation_${new Date().toISOString().split('T')[0]}.pdf`);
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
