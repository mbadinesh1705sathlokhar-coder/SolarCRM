import { Component, OnInit, AfterViewInit, OnDestroy, ViewChild, ElementRef, HostListener, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { ProjectService } from '../../services/project.service';
import { Project, ClientPayment } from '../../models/project.model';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

import { RouterModule } from '@angular/router';
import { MasterListService } from '../../services/master-list.service';
import { AuthService } from '../../services/auth.service';

interface FilterCheckOption {
  label: string;
  selected: boolean;
}

@Component({
  selector: 'app-payment-ledger',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './payment-ledger.component.html',
  styleUrls: ['./payment-ledger.component.css']
})
export class PaymentLedgerComponent implements OnInit, AfterViewInit, OnDestroy {
  private projectService = inject(ProjectService);
  private masterListService = inject(MasterListService);
  private authService = inject(AuthService);
  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);

  invoiceBillings: any[] = [];

  closingValueTolerance = 100;

  isFullyPaid(p: Partial<Project>): boolean {
    const val = Number(p.siteValue) || 0;
    const rec = Number(p.received) || 0;
    return (val - rec) <= (this.closingValueTolerance || 100);
  }

  formatCapacity(val: string | undefined | null): string {
    if (!val) return '3 kW';
    const str = String(val).trim();
    if (!str) return '3 kW';
    if (str.toLowerCase().includes('mw')) return str;
    const cleaned = str.replace(/\s*kw\s*/gi, '').trim();
    return cleaned ? `${cleaned} kW` : '3 kW';
  }

  cleanClientSiteName(val: string | undefined | null): string {
    if (!val) return '';
    return String(val).replace(/(\d+(?:\.\d+)?)\s*(?:kw\s*)+/gi, '$1 kW').trim();
  }

  formatClientName(val: string | undefined | null): string {
    if (!val) return '';
    const str = String(val).trim();
    if (str.includes(':')) {
      const parts = str.split(':');
      if (parts.length > 1) {
        const subParts = parts[1].split(',');
        if (subParts.length >= 2) return subParts[1].trim();
        return subParts[0].trim();
      }
    }
    return str;
  }

  paymentModeOptions: string[] = [
    'Bank Transfer / NEFT',
    'Bank Transfer / IMPS',
    'Cheque / DD',
    'UPI',
    'Bank Deposit'
  ];

  @ViewChild('topScrollWrapper') topScrollWrapper?: ElementRef<HTMLDivElement>;
  @ViewChild('tableWrapper') tableWrapper?: ElementRef<HTMLDivElement>;
  @ViewChild('dataTableEl') dataTableEl?: ElementRef<HTMLTableElement>;

  tableScrollWidth = 0;
  tableClientWidth = 0;
  private isSyncingTop = false;
  private isSyncingBottom = false;
  private resizeObserver?: ResizeObserver;

  payments: ClientPayment[] = [];
  projects: Project[] = [];
  loading = false;
  searchQuery = '';
  dueFilter: 'All' | 'HasDue' | 'Paid' = 'All';
  orderByFilter: string = 'All';
  orderByOptions: string[] = ['K KARTHIKEYAN', 'K SATHISH', 'S KARTHIKEYAN', 'SOUNDARARAJAN M', 'V SHARATH'];
  siteIdSortDirection: 'asc' | 'desc' | 'none' = 'desc';

  // View Mode: 'transactions' (Matches Screenshot 2: Date, Client / Site Name, Site ID, Payment Mode, Remarks, Payment Received) vs 'clients' (Screenshot 1 Client Summary)
  activeViewMode: 'transactions' | 'clients' = 'transactions';
  paymentModeFilter: string = 'All';
  paymentDateSortDirection: 'desc' | 'asc' = 'desc';
  paymentCurrentPage = 1;
  paymentPageSize = 25;

  updateOrderByOptions(): void {
    const list = new Set<string>(['K KARTHIKEYAN', 'K SATHISH', 'S KARTHIKEYAN', 'SOUNDARARAJAN M', 'V SHARATH']);
    this.projects.forEach(p => {
      if (p.orderBy && p.orderBy.trim()) {
        list.add(p.orderBy.trim());
      }
    });
    this.orderByOptions = Array.from(list).sort((a, b) => a.localeCompare(b));
  }

  // Pagination for Client List (max 115 clients, 0 duplicates)
  currentPage = 1;
  pageSize = 20;

  // --- CLIENT-SPECIFIC PAYMENT MODAL STATE ---
  isClientModalOpen = false;
  selectedProjectRef: Project | null = null;
  clientPaymentsList: ClientPayment[] = [];
  loadingClientPayments = false;

  // Form State for Adding / Editing Payment within Client Modal
  isAddingOrEditingPayment = false;
  isEditingPastRecord = false;
  editingPaymentId: number | null = null;
  editingOriginalAmount: number = 0;

  formData = {
    dateInput: '', // dd-mm-yyyy
    siteId: '',
    clientName: '',
    clientSiteName: '',
    paymentMode: 'Bank Transfer / NEFT',
    remarks: '',
    amount: null as number | null
  };

  // --- ADD NEW CLIENT MODAL STATE ---
  isAddClientModalOpen = false;
  savingClient = false;
  newClientForm: any = null;

  alertMessage: { text: string; type: 'success' | 'danger' } | null = null;

  // --- EXCEL UPLOAD MODAL STATE ---
  isExcelModalOpen = false;
  excelRawRows: any[] = [];
  excelHeaders: string[] = [];
  excelMapping = {
    clientName: '',
    siteId: '',
    siteValue: '',
    received: '',
    orderBy: '',
    paymentDate: '',
    paymentMode: '',
    amount: ''
  };

  ngOnInit(): void {
    this.loadProjects();
    this.loadPayments();
    this.loadInvoiceBillings();
    this.loadClosingTolerance();
    this.loadEngineers();
  }

  loadInvoiceBillings(): void {
    this.http.get<{ success: boolean; data: any[] }>('http://localhost:2000/api/invoice-billings').subscribe({
      next: (res) => {
        if (res?.success && Array.isArray(res.data)) {
          this.invoiceBillings = res.data;
          this.cdr.markForCheck();
        }
      },
      error: () => {}
    });
  }

  getBilledValueForClient(c: Partial<Project>): number {
    if (!c || !this.invoiceBillings.length) return 0;
    const targetSid = (c.siteId || '').toLowerCase().trim();
    const targetName = (c.clientName || '').toLowerCase().trim();
    const sum = this.invoiceBillings.reduce((acc, inv) => {
      const invSid = (inv.siteId || '').toLowerCase().trim();
      const invName = (inv.clientName || '').toLowerCase().trim();
      if (targetSid && invSid && invSid === targetSid) {
        return acc + (Number(inv.invoiceValue) || 0);
      }
      if (!invSid && targetName && invName && invName === targetName) {
        return acc + (Number(inv.invoiceValue) || 0);
      }
      return acc;
    }, 0);
    return parseFloat(sum.toFixed(2));
  }

  getNonBilledValueForClient(c: Partial<Project>): number {
    const siteVal = Number(c?.siteValue) || 0;
    if (siteVal <= 0) return 0;
    const billed = this.getBilledValueForClient(c);
    return Math.max(0, parseFloat((siteVal - billed).toFixed(2)));
  }

  loadEngineers(): void {
    this.masterListService.getList('Engineer').subscribe({
      next: (res: any) => {
        if (res?.data?.items && res.data.items.length > 0) {
          const set = new Set<string>([...res.data.items, 'K KARTHIKEYAN', 'K SATHISH', 'S KARTHIKEYAN', 'SOUNDARARAJAN M', 'V SHARATH']);
          this.orderByOptions = Array.from(set).sort((a, b) => a.localeCompare(b));
        }
      }
    });
  }

  normalizeToIsoDate(val: any): string {
    if (!val) return new Date().toISOString().substring(0, 10);
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return new Date().toISOString().substring(0, 10);
      const yyyy = val.getFullYear();
      const mm = String(val.getMonth() + 1).padStart(2, '0');
      const dd = String(val.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    if (typeof val === 'number' || (typeof val === 'string' && /^\d{5}(\.\d+)?$/.test(val.trim()))) {
      const num = typeof val === 'number' ? val : parseFloat(val.trim());
      if (num > 10000 && num < 100000) {
        const jsDate = new Date(Math.round((num - 25569) * 86400 * 1000));
        if (!isNaN(jsDate.getTime())) {
          const yyyy = jsDate.getUTCFullYear();
          const mm = String(jsDate.getUTCMonth() + 1).padStart(2, '0');
          const dd = String(jsDate.getUTCDate()).padStart(2, '0');
          return `${yyyy}-${mm}-${dd}`;
        }
      }
    }

    const str = String(val).trim().replace(/[T\s].*$/, '');
    if (!str) return new Date().toISOString().substring(0, 10);

    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return str;
    }

    if (str.includes('-') || str.includes('/') || str.includes('.')) {
      const parts = str.split(/[-/.]/).map(p => p.trim());

      if (parts.length === 3) {
        let p0 = parseInt(parts[0], 10);
        let p1 = parseInt(parts[1], 10);
        let p2 = parseInt(parts[2], 10);

        if (!isNaN(p0) && !isNaN(p1) && !isNaN(p2)) {
          let year = p2;
          let month = 0;
          let day = 0;

          if (p0 > 1000) {
            year = p0;
            if (p1 > 12) { month = p2; day = p1; }
            else { month = p1; day = p2; }
          } else {
            if (year < 100) year += 2000;

            // Always default to DD-MM-YYYY / DD/MM/YYYY (Indian format)
            if (p1 > 12 && p0 <= 12) {
              month = p0;
              day = p1;
            } else {
              day = p0;
              month = p1;
            }
          }

          if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            const yStr = String(year);
            const mStr = String(month).padStart(2, '0');
            const dStr = String(day).padStart(2, '0');
            return `${yStr}-${mStr}-${dStr}`;
          }
        }
      }
    }

    const dObj = new Date(str);
    if (!isNaN(dObj.getTime())) {
      const yyyy = dObj.getFullYear();
      const mm = String(dObj.getMonth() + 1).padStart(2, '0');
      const dd = String(dObj.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    return new Date().toISOString().substring(0, 10);
  }

  onExcelFileSelected(event: any): void {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e: any) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });

        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          this.showAlert('Selected Excel workbook contains no sheets.', 'danger');
          return;
        }

        const parseNumStr = (valStr: any) => {
          if (valStr === undefined || valStr === null) return 0;
          if (typeof valStr === 'number') return valStr;
          const str = String(valStr).trim();
          if (!str || str.startsWith('#')) return 0;
          return parseFloat(str.replace(/[^0-9.-]/g, '')) || 0;
        };

        const evaluateSheet = (sheetName: string) => {
          const ws = workbook.Sheets[sheetName];
          if (!ws) return null;
          const rawArrayRows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
          if (!rawArrayRows || rawArrayRows.length === 0) return null;

          let headerRowIndex = -1;
          let colIdx: any = null;

          for (let i = 0; i < Math.min(15, rawArrayRows.length); i++) {
            const row = rawArrayRows[i] || [];
            const cells = row.map((c: any) => String(c || '').toLowerCase().trim());
            let matchCount = 0;
            if (cells.some((c: string) => c.includes('date'))) matchCount++;
            if (cells.some((c: string) => c.includes('site') || c.includes('client'))) matchCount++;
            if (cells.some((c: string) => c.includes('mode') || c.includes('remarks'))) matchCount++;
            if (cells.some((c: string) => c.includes('received') || c.includes('amount') || c.includes('paid'))) matchCount++;

            if (matchCount >= 2) {
              headerRowIndex = i;
              const headerCells = row.map((c: any) => String(c || '').toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
              const findColIndex = (keywords: string[]) => {
                for (const kw of keywords) {
                  const exactIdx = headerCells.findIndex((h: string) => h === kw);
                  if (exactIdx !== -1) return exactIdx;
                }
                for (const kw of keywords) {
                  const idx = headerCells.findIndex((h: string) => h.includes(kw));
                  if (idx !== -1) return idx;
                }
                return -1;
              };

              colIdx = {
                sNo: findColIndex(['sno', 'slno', 'serialno']),
                mop: findColIndex(['mop', 'monthofpayment', 'month']),
                date: findColIndex(['date', 'paymentdate']),
                clientSiteName: findColIndex(['clientsitename', 'sitename', 'clientname', 'client']),
                siteId: findColIndex(['siteid', 'projectid', 'site']),
                paymentMode: findColIndex(['paymentmode', 'mode', 'type', 'channel', 'paymentthrough']),
                remarks: findColIndex(['remarks', 'installment', 'notes', 'comments', 'description']),
                amount: findColIndex(['paymentreceived', 'received', 'amount', 'paid', 'amountreceived'])
              };
              break;
            }
          }

          // Fallback if header not detected but rows have data
          if (!colIdx || (colIdx.date === -1 && colIdx.amount === -1)) {
            for (let i = 0; i < Math.min(5, rawArrayRows.length); i++) {
              const row = rawArrayRows[i];
              if (row && row.length >= 8) {
                colIdx = { sNo: 0, mop: 1, date: 2, clientSiteName: 3, siteId: 4, paymentMode: 5, remarks: 6, amount: 7 };
                headerRowIndex = i - 1;
                break;
              } else if (row && row.length >= 6) {
                colIdx = { sNo: -1, mop: -1, date: 0, clientSiteName: 1, siteId: 2, paymentMode: 3, remarks: 4, amount: 5 };
                headerRowIndex = i - 1;
                break;
              }
            }
          }

          if (!colIdx) return null;

          const startIdx = headerRowIndex !== -1 ? headerRowIndex + 1 : 0;
          const parsedPayments: Partial<ClientPayment>[] = [];

          for (let r = startIdx; r < rawArrayRows.length; r++) {
            const arrRow = rawArrayRows[r];
            if (!arrRow || arrRow.length === 0 || arrRow.every((cell: any) => cell === undefined || cell === null || String(cell).trim() === '')) {
              continue;
            }

            const rowJoined = arrRow.map((c: any) => String(c || '').trim()).join(' ').toLowerCase();
            if (rowJoined.includes('total :') || rowJoined.startsWith('total ')) {
              continue;
            }

            const rawDate = colIdx.date !== -1 ? arrRow[colIdx.date] : '';
            let clientSiteName = colIdx.clientSiteName !== -1 ? String(arrRow[colIdx.clientSiteName] || '').trim() : '';
            let siteId = colIdx.siteId !== -1 ? String(arrRow[colIdx.siteId] || '').trim() : '';
            const paymentMode = colIdx.paymentMode !== -1 ? String(arrRow[colIdx.paymentMode] || '').trim() : '';
            const remarks = colIdx.remarks !== -1 ? String(arrRow[colIdx.remarks] || '').trim() : '';
            const amountRaw = colIdx.amount !== -1 ? arrRow[colIdx.amount] : 0;

            if (siteId.startsWith('#') || /^\d{5}$/.test(siteId)) {
              siteId = '';
            }
            if (clientSiteName.startsWith('#') || /^\d{5}$/.test(clientSiteName)) {
              clientSiteName = '';
            }

            const spFromSiteId = siteId.match(/SP[-_\s]*(\d+)/i);
            const spFromClientSite = clientSiteName.match(/SP[-_\s]*(\d+)/i);
            if (spFromSiteId) {
              siteId = `SP${spFromSiteId[1]}`;
            } else if (spFromClientSite) {
              siteId = `SP${spFromClientSite[1]}`;
            } else if (!siteId && clientSiteName.includes(':')) {
              siteId = clientSiteName.split(':')[0].trim().toUpperCase();
            }

            const amount = parseNumStr(amountRaw);
            if (amount <= 0) continue;
            if (!siteId && !clientSiteName) continue;
            if (siteId.toLowerCase() === 'site id' || clientSiteName.toLowerCase().includes('client / site') || remarks.toLowerCase() === 'remarks') {
              continue;
            }

            const isoDate = this.normalizeToIsoDate(rawDate);
            const mop = this.deriveMoPFromDate(isoDate);
            const clientName = this.formatClientName(clientSiteName) || siteId;

            parsedPayments.push({
              sNo: parsedPayments.length + 1,
              paymentDate: isoDate,
              mop: mop || 'Current',
              siteId: (siteId || 'UNASSIGNED').toUpperCase(),
              clientName: clientName,
              clientSiteName: clientSiteName || `${siteId} : ${clientName}`,
              amount: amount,
              paymentMode: paymentMode || 'Bank Transfer / NEFT',
              remarks: remarks || '1st Advance Payment'
            });
          }

          return {
            sheetName,
            payments: parsedPayments
          };
        };

        // Scan all sheets in the workbook
        const candidates: { sheetName: string; payments: Partial<ClientPayment>[] }[] = [];
        for (const name of workbook.SheetNames) {
          const evalRes = evaluateSheet(name);
          if (evalRes && evalRes.payments.length > 0) {
            candidates.push(evalRes);
          }
        }

        if (candidates.length === 0) {
          this.showAlert('No valid payment transaction rows found in Excel sheet.', 'danger');
          return;
        }

        // Rank sheets: highest priority to names with payment/ledger/client, then largest number of rows
        candidates.sort((a, b) => {
          const aLower = a.sheetName.toLowerCase();
          const bLower = b.sheetName.toLowerCase();
          const aScore = (aLower.includes('payment') ? 20 : 0) + (aLower.includes('ledger') ? 10 : 0) + (aLower.includes('client') ? 5 : 0);
          const bScore = (bLower.includes('payment') ? 20 : 0) + (bLower.includes('ledger') ? 10 : 0) + (bLower.includes('client') ? 5 : 0);
          if (aScore !== bScore) return bScore - aScore;
          return b.payments.length - a.payments.length;
        });

        const best = candidates[0];
        const paymentsBatch = best.payments;

        console.log(`[Excel Upload] Selected sheet "${best.sheetName}" with ${paymentsBatch.length} payment transactions.`);
        this.showAlert(`Syncing ${paymentsBatch.length} client payment records from "${best.sheetName}"...`, 'success');

        const res = await lastValueFrom(this.projectService.bulkUploadPayments(paymentsBatch, true));
        this.projectService.clearCache();
        this.loadProjects();
        this.loadPayments();
        this.showAlert(res?.message || `Successfully synced all ${paymentsBatch.length} client payment transaction records from Excel sheet "${best.sheetName}"!`, 'success');
        event.target.value = '';
      } catch (err: any) {
        console.error('Error parsing Excel payment file:', err);
        this.showAlert('Failed to read Excel file: ' + err.message, 'danger');
        event.target.value = '';
      }
    };

    reader.readAsArrayBuffer(file);
  }

  closeExcelModal(): void {
    this.isExcelModalOpen = false;
    this.excelRawRows = [];
    this.excelHeaders = [];
  }

  confirmImportExcel(): void {
    this.closeExcelModal();
  }

  loadClosingTolerance(): void {
    this.masterListService.getAllLists().subscribe({
      next: (res) => {
        if (res.success && res.data) {
          const norm = (s: string) => (s || '').toLowerCase().replace(/[\s_-]+/g, '');
          const match = res.data.find(l => norm(l.title) === 'closingvalue');
          if (match && match.items && match.items.length > 0) {
            const val = parseFloat(match.items[0]);
            if (!isNaN(val) && val >= 0) this.closingValueTolerance = val;
          }
        }
      }
    });
  }

  ngAfterViewInit(): void {
    this.updateTableWidth();
    if (typeof window !== 'undefined' && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.updateTableWidth();
      });
      if (this.tableWrapper?.nativeElement) {
        this.resizeObserver.observe(this.tableWrapper.nativeElement);
      }
      if (this.dataTableEl?.nativeElement) {
        this.resizeObserver.observe(this.dataTableEl.nativeElement);
      }
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  updateTableWidth(): void {
    setTimeout(() => {
      if (this.dataTableEl?.nativeElement && this.tableWrapper?.nativeElement) {
        this.tableScrollWidth = this.dataTableEl.nativeElement.scrollWidth;
        this.tableClientWidth = this.tableWrapper.nativeElement.clientWidth;
        if (this.topScrollWrapper?.nativeElement) {
          this.topScrollWrapper.nativeElement.scrollLeft = this.tableWrapper.nativeElement.scrollLeft;
        }
        this.cdr.markForCheck();
      }
    }, 50);
  }

  onTopScroll(): void {
    if (this.isSyncingBottom) return;
    this.isSyncingTop = true;
    if (this.tableWrapper?.nativeElement && this.topScrollWrapper?.nativeElement) {
      this.tableWrapper.nativeElement.scrollLeft = this.topScrollWrapper.nativeElement.scrollLeft;
    }
    requestAnimationFrame(() => {
      this.isSyncingTop = false;
    });
  }

  onTableScroll(): void {
    if (this.isSyncingTop) return;
    this.isSyncingBottom = true;
    if (this.topScrollWrapper?.nativeElement && this.tableWrapper?.nativeElement) {
      this.topScrollWrapper.nativeElement.scrollLeft = this.tableWrapper.nativeElement.scrollLeft;
    }
    requestAnimationFrame(() => {
      this.isSyncingBottom = false;
    });
  }

  private isWarehouse(p: Project): boolean {
    const siteId = (p.siteId || '').toUpperCase().trim();
    const name = (p.clientName || '').toLowerCase().trim();
    return siteId === 'WAREHOUSE' || name.includes('warehouse');
  }

  loadProjects(): void {
    const cached = this.projectService.getCachedProjects();
    if (cached && cached.length > 0) {
      this.projects = cached.filter(p => !this.isWarehouse(p));
      this.updateOrderByOptions();
      this.loading = false;
      this.updateTableWidth();
    } else {
      this.loading = true;
    }
    this.cdr.markForCheck();

    this.projectService.getProjects().subscribe({
      next: (res) => {
        if (res.success) {
          this.projects = (res.data || []).filter(p => !this.isWarehouse(p));
          this.updateOrderByOptions();
          this.updateTableWidth();
        }
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        console.error('Error loading projects:', err);
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  loadPayments(): void {
    const cached = this.projectService.getCachedPayments();
    if (cached) {
      this.payments = cached;
      this.updateTableWidth();
      this.cdr.markForCheck();
    }

    this.projectService.getPayments().subscribe({
      next: (res) => {
        if (res.success) {
          this.payments = res.data;
          this.updateTableWidth();
          this.cdr.markForCheck();
        }
      },
      error: (err) => {
        console.error('Error loading payments:', err);
        this.cdr.markForCheck();
      }
    });
  }

  // Summary Metrics calculated from unique clients
  get totalCollections(): number {
    return this.projects.reduce((acc, p) => acc + (Number(p.received) || 0), 0);
  }

  get totalDueRecoverable(): number {
    return this.projects.reduce((acc, p) => acc + (Number(p.due) || 0), 0);
  }

  get totalContractValue(): number {
    return this.projects.reduce((acc, p) => acc + (Number(p.siteValue) || 0), 0);
  }

  get totalClientsCount(): number {
    return this.projects.length;
  }

  // Filtered unique clients (0 duplicates, maximum 115)
  get filteredClients(): Project[] {
    let list = this.projects;
    if (this.searchQuery) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter(p =>
        p.siteId?.toLowerCase().includes(q) ||
        p.clientName?.toLowerCase().includes(q) ||
        p.location?.toLowerCase().includes(q) ||
        p.orderBy?.toLowerCase().includes(q)
      );
    }
    if (this.dueFilter === 'HasDue') {
      list = list.filter(p => !this.isFullyPaid(p));
    } else if (this.dueFilter === 'Paid') {
      list = list.filter(p => this.isFullyPaid(p));
    }

    if (this.orderByFilter !== 'All') {
      list = list.filter(p => (p.orderBy || '').trim().toLowerCase() === this.orderByFilter.trim().toLowerCase());
    }

    if (this.siteIdSortDirection !== 'none') {
      const dir = this.siteIdSortDirection;
      list = [...list].sort((a, b) => {
        const idA = a.siteId || '';
        const idB = b.siteId || '';
        const matchA = idA.match(/\d+/);
        const matchB = idB.match(/\d+/);
        const numA = matchA ? parseInt(matchA[0], 10) : NaN;
        const numB = matchB ? parseInt(matchB[0], 10) : NaN;

        if (!isNaN(numA) && !isNaN(numB)) {
          if (numA !== numB) {
            return dir === 'asc' ? numA - numB : numB - numA;
          }
        }
        return dir === 'asc'
          ? idA.localeCompare(idB, undefined, { numeric: true, sensitivity: 'base' })
          : idB.localeCompare(idA, undefined, { numeric: true, sensitivity: 'base' });
      });
    }

    return list;
  }

  toggleSiteIdSort(): void {
    this.siteIdSortDirection = this.siteIdSortDirection === 'desc' ? 'asc' : 'desc';
    this.currentPage = 1;
    this.updateTableWidth();
    this.cdr.markForCheck();
  }

  get paginatedClients(): Project[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.filteredClients.slice(start, start + this.pageSize);
  }

  onSearchChange(): void {
    this.currentPage = 1;
    this.paymentCurrentPage = 1;
    this.updateTableWidth();
  }

  get uniquePaymentModes(): string[] {
    const set = new Set<string>();
    this.payments.forEach(p => {
      if (p.paymentMode && p.paymentMode.trim()) set.add(p.paymentMode.trim());
    });
    return Array.from(set).sort();
  }

  get filteredPayments(): ClientPayment[] {
    let list = this.payments;
    if (this.searchQuery) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter(p =>
        (p.siteId || '').toLowerCase().includes(q) ||
        (p.clientName || '').toLowerCase().includes(q) ||
        (p.clientSiteName || '').toLowerCase().includes(q) ||
        (p.remarks || '').toLowerCase().includes(q) ||
        (p.paymentMode || '').toLowerCase().includes(q) ||
        (p.paymentDate || '').toLowerCase().includes(q) ||
        (p.formattedDate || '').toLowerCase().includes(q)
      );
    }
    if (this.paymentModeFilter && this.paymentModeFilter !== 'All') {
      list = list.filter(p => (p.paymentMode || '').toLowerCase() === this.paymentModeFilter.toLowerCase());
    }
    if (this.paymentDateSortDirection === 'asc') {
      list = [...list].sort((a, b) => (a.paymentDate || '').localeCompare(b.paymentDate || ''));
    } else {
      list = [...list].sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
    }
    return list;
  }

  get paginatedPayments(): ClientPayment[] {
    const start = (this.paymentCurrentPage - 1) * this.paymentPageSize;
    return this.filteredPayments.slice(start, start + this.paymentPageSize);
  }

  get totalPaymentPages(): number {
    return Math.ceil(this.filteredPayments.length / this.paymentPageSize) || 1;
  }

  changePaymentPage(page: number): void {
    if (page >= 1 && page <= this.totalPaymentPages) {
      this.paymentCurrentPage = page;
    }
  }

  togglePaymentDateSort(): void {
    this.paymentDateSortDirection = this.paymentDateSortDirection === 'desc' ? 'asc' : 'desc';
    this.paymentCurrentPage = 1;
  }

  onPaymentModeFilterChange(): void {
    this.paymentCurrentPage = 1;
  }

  onDueFilterChange(): void {
    this.currentPage = 1;
    this.updateTableWidth();
  }

  onOrderByFilterChange(): void {
    this.currentPage = 1;
    this.updateTableWidth();
  }

  onDatePickerChange(isoDate: string): void {
    if (isoDate) {
      this.formData.dateInput = this.toDisplayDate(isoDate);
      this.cdr.markForCheck();
      this.cdr.detectChanges();
    }
  }

  openDatePicker(picker: HTMLInputElement): void {
    if (!picker) return;
    try {
      if (typeof picker.showPicker === 'function') {
        picker.showPicker();
      } else {
        picker.focus();
        picker.click();
      }
    } catch {
      try {
        picker.focus();
        picker.click();
      } catch (err) {
        console.error('Failed to open date picker:', err);
      }
    }
  }

  // Format Helper: Converts yyyy-mm-dd to dd-mm-yyyy
  toDisplayDate(isoStr: string | undefined | null): string {
    if (!isoStr) return '';
    const iso = this.normalizeToIsoDate(isoStr);
    if (!iso || iso.length < 10) return String(isoStr).trim();
    const parts = iso.substring(0, 10).split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      const yyyy = parts[0];
      const mm = parts[1].padStart(2, '0');
      const dd = parts[2].padStart(2, '0');
      return `${dd}-${mm}-${yyyy}`;
    }
    return String(isoStr).trim();
  }

  // Format Helper: Converts dd-mm-yyyy or date picker to yyyy-mm-dd
  toIsoDate(inputStr: string | undefined): string {
    if (!inputStr) return new Date().toISOString().slice(0, 10);
    return this.normalizeToIsoDate(inputStr);
  }

  // Format Helper: Get today formatted as dd-mm-yyyy
  getTodayDisplayDate(): string {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }

  // Derive Month of Payment e.g. "Jan-26"
  deriveMoPFromDate(dateStr: string): string {
    const iso = this.toIsoDate(dateStr);
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
  }

  // Calculate ordinal installment title e.g. "1st Payment", "2nd Payment", "3rd Payment"
  getOrdinalLabel(count: number): string {
    const n = count + 1;
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    const suffix = s[(v - 20) % 10] || s[v] || s[0];
    return `${n}${suffix} Payment`;
  }

  // --- ADD NEW CLIENT ACTIONS ---
  getEmptyClientForm(): any {
    return {
      awardedDate: this.toIsoDate(this.getTodayDisplayDate()),
      siteId: '',
      clientName: '',
      location: '',
      contactNo: '',
      emailId: '',
      address: '',
      siteCapacity: '5',
      siteValue: null as number | null,
      siteType: 'Residential',
      systemType: 'On Grid',
      siteCategory: 'Tata SPG Order',
      clientType: 'Individual',
      saleType: 'B2C',
      orderBy: 'K KARTHIKEYAN',
      received: 0,
      due: 0
    };
  }

  openAddClientModal(): void {
    this.newClientForm = this.getEmptyClientForm();
    this.suggestNextSiteId();
    this.isAddClientModalOpen = true;
  }

  closeAddClientModal(): void {
    this.isAddClientModalOpen = false;
    this.savingClient = false;
  }

  suggestNextSiteId(): void {
    let maxNum = 0;
    for (const p of this.projects) {
      const m = p.siteId?.match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    this.newClientForm.siteId = maxNum > 0 ? `SP${maxNum + 1}` : 'SP101';
  }

  calculateNewClientDue(): void {
    const val = Number(this.newClientForm.siteValue) || 0;
    const rec = Number(this.newClientForm.received) || 0;
    this.newClientForm.due = Math.max(0, val - rec);
  }

  saveNewClient(): void {
    if (!this.newClientForm.clientName?.trim()) {
      this.showAlert('Please enter the Client Name', 'danger');
      return;
    }
    if (!this.newClientForm.siteId?.trim()) {
      this.showAlert('Please enter the Site ID', 'danger');
      return;
    }
    const siteValue = Number(this.newClientForm.siteValue) || 0;
    if (siteValue <= 0) {
      this.showAlert('Please enter a valid Site Agreement Value', 'danger');
      return;
    }

    const initReceived = Number(this.newClientForm.received) || 0;
    this.calculateNewClientDue();
    this.savingClient = true;

    const payload = {
      ...this.newClientForm,
      siteValue: siteValue,
      received: initReceived,
      due: Math.max(0, siteValue - initReceived),
      siteExpenses: 0,
      materialsSupply: false,
      installation: false,
      ebProcess: false,
      documents: false,
      warranty: false,
      handedOver: false
    };

    this.projectService.createProject(payload).subscribe({
      next: (res) => {
        if (res.success) {
          const createdClient = res.data;
          // If initial received payment entered, record it into ClientPaymentLedger
          if (initReceived > 0) {
            const todayDisplay = this.getTodayDisplayDate();
            const mop = this.deriveMoPFromDate(todayDisplay);
            const todayIso = this.toIsoDate(todayDisplay);
            this.projectService.createPayment({
              paymentDate: todayIso,
              mop: mop || 'Current',
              siteId: createdClient.siteId,
              clientName: createdClient.clientName,
              clientSiteName: `${createdClient.siteId} : ${this.formatCapacity(createdClient.siteCapacity)}, ${createdClient.clientName}, ${createdClient.location || 'Chennai'}`,
              amount: initReceived,
              paymentMode: 'Bank Transfer / NEFT',
              remarks: 'Initial Advance / 1st Payment recorded at client registration'
            }).subscribe({
              next: () => {
                this.finishClientCreation(createdClient);
              },
              error: () => {
                this.finishClientCreation(createdClient);
              }
            });
          } else {
            this.finishClientCreation(createdClient);
          }
        } else {
          this.savingClient = false;
          this.showAlert(res.message || 'Failed to create client.', 'danger');
        }
      },
      error: (err) => {
        this.savingClient = false;
        console.error('Error creating client:', err);
        this.showAlert(err.error?.message || 'Error creating client record.', 'danger');
      }
    });
  }

  private finishClientCreation(client: Project): void {
    this.savingClient = false;
    this.closeAddClientModal();
    this.showAlert(`Client "${client.clientName}" (${client.siteId}) successfully added!`, 'success');
    this.loadProjects();
    this.loadPayments();
  }

  // --- CLIENT-SPECIFIC PAYMENT MODAL METHODS ---

  /**
   * Open the client-specific payment modal.
   * Only displays the particular client, their past payments, and allows adding/editing payments.
   */
  openClientPaymentModal(clientOrSiteId: Project | string, startAdding: boolean = false): void {
    let siteId = '';
    if (typeof clientOrSiteId === 'string') {
      siteId = clientOrSiteId.trim();
      this.selectedProjectRef = this.projects.find(p => p.siteId.toLowerCase() === siteId.toLowerCase()) || null;
    } else {
      this.selectedProjectRef = clientOrSiteId;
      siteId = clientOrSiteId.siteId;
    }

    if (!siteId) return;

    // Instant pre-population from in-memory payments
    const cleanSiteId = siteId.replace(/:/g, '').trim().toLowerCase();
    const matched = this.payments.filter(p => (p.siteId || '').replace(/:/g, '').trim().toLowerCase() === cleanSiteId);
    this.clientPaymentsList = matched.length > 0 ? [...matched] : [];

    this.isClientModalOpen = true;
    this.isAddingOrEditingPayment = false;
    this.isEditingPastRecord = false;
    this.editingPaymentId = null;

    this.loadClientPayments(siteId, startAdding);
  }

  loadClientPayments(siteId: string, triggerAddAfterLoad: boolean = false): void {
    const cleanSiteId = siteId.replace(/:/g, '').trim();
    if (this.clientPaymentsList.length === 0) {
      this.loadingClientPayments = true;
    }
    this.cdr.markForCheck();

    this.projectService.getPayments({ siteId: cleanSiteId }).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.clientPaymentsList = res.data;
          
          if (this.selectedProjectRef) {
            this.selectedProjectRef.received = res.totalAmount;
            this.selectedProjectRef.due = Math.max(0, (Number(this.selectedProjectRef.siteValue) || 0) - res.totalAmount);
          }
        }
        this.loadingClientPayments = false;
        this.cdr.markForCheck();
        if (triggerAddAfterLoad) {
          this.startAddNewPayment();
        }
      },
      error: (err) => {
        console.error('Error loading client payments:', err);
        this.loadingClientPayments = false;
        if (this.clientPaymentsList.length === 0) {
          this.clientPaymentsList = this.payments.filter(p => (p.siteId || '').replace(/:/g, '').trim().toLowerCase() === cleanSiteId.toLowerCase());
        }
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * Reveal the "+ Add New Payment" form specifically for this client.
   * Site ID is automatically filled and locked. Remarks auto-suggests the next installment.
   */
  startAddNewPayment(): void {
    if (!this.selectedProjectRef) return;
    if (!this.canAdd()) {
      this.showAlert('You do not have permission to add payment entries.', 'danger');
      return;
    }

    this.isAddingOrEditingPayment = true;
    this.isEditingPastRecord = false;
    this.editingPaymentId = null;
    this.editingOriginalAmount = 0;

    const nextRemark = this.getOrdinalLabel(this.clientPaymentsList.length);

    this.formData = {
      dateInput: this.getTodayDisplayDate(),
      siteId: this.selectedProjectRef.siteId,
      clientName: this.selectedProjectRef.clientName,
      clientSiteName: `${this.selectedProjectRef.siteId} : ${this.formatCapacity(this.selectedProjectRef.siteCapacity)}, ${this.selectedProjectRef.clientName}, ${this.selectedProjectRef.location || 'Chennai'}`,
      paymentMode: 'Bank Transfer / NEFT',
      remarks: nextRemark,
      amount: null
    };

    this.scrollToPaymentForm();
  }

  /**
   * Edit an existing past payment record for this client.
   */
  startEditPastRecord(p: ClientPayment): void {
    if (!this.selectedProjectRef && p.siteId) {
      this.selectedProjectRef = this.projects.find(proj => proj.siteId === p.siteId) || null;
      if (this.selectedProjectRef) {
        this.openClientPaymentModal(this.selectedProjectRef.siteId);
      }
    }
    if (!this.selectedProjectRef && p.siteId) {
      this.openClientPaymentModal(p.siteId);
    }
    if (!this.canEdit()) {
      this.showAlert('You do not have permission to edit payment entries.', 'danger');
      return;
    }

    this.isAddingOrEditingPayment = true;
    this.isEditingPastRecord = true;
    this.editingPaymentId = p.id || null;
    this.editingOriginalAmount = Number(p.amount) || 0;

    const displayDate = p.formattedDate || this.toDisplayDate(p.paymentDate);

    const sid = this.selectedProjectRef?.siteId || p.siteId || '';
    const cname = this.selectedProjectRef?.clientName || p.clientName || sid;
    this.formData = {
      dateInput: displayDate,
      siteId: sid,
      clientName: cname,
      clientSiteName: this.cleanClientSiteName(p.clientSiteName) || `${sid} : ${cname}`,
      paymentMode: p.paymentMode || 'Bank Transfer / NEFT',
      remarks: p.remarks || '',
      amount: p.amount
    };

    this.scrollToPaymentForm();
  }

  private scrollToPaymentForm(): void {
    setTimeout(() => {
      const el = document.getElementById('payment-form-card');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 60);
  }

  cancelPaymentSubForm(): void {
    this.isAddingOrEditingPayment = false;
    this.isEditingPastRecord = false;
    this.editingPaymentId = null;
    this.editingOriginalAmount = 0;
  }

  closeClientModal(): void {
    this.isClientModalOpen = false;
    this.selectedProjectRef = null;
    this.clientPaymentsList = [];
    this.cancelPaymentSubForm();
  }

  // Sum of client payments
  get clientTotalReceived(): number {
    if (!this.clientPaymentsList.length) return Number(this.selectedProjectRef?.received) || 0;
    return this.clientPaymentsList.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }

  get clientCurrentDue(): number {
    const siteVal = Number(this.selectedProjectRef?.siteValue) || 0;
    return Math.max(0, siteVal - this.clientTotalReceived);
  }

  // Live preview calculations while typing in the amount field
  get liveNewReceived(): number {
    const base = this.clientTotalReceived;
    const inputAmt = Number(this.formData.amount) || 0;
    if (this.isEditingPastRecord) {
      return base - this.editingOriginalAmount + inputAmt;
    }
    return base + inputAmt;
  }

  get liveNewDue(): number {
    const siteVal = Number(this.selectedProjectRef?.siteValue) || 0;
    return Math.max(0, siteVal - this.liveNewReceived);
  }

  submitClientPayment(): void {
    if (!this.selectedProjectRef) return;

    if (this.isEditingPastRecord && !this.canEdit()) {
      this.showAlert('You do not have permission to edit payment entries.', 'danger');
      return;
    }
    if (!this.isEditingPastRecord && !this.canAdd()) {
      this.showAlert('You do not have permission to add payment entries.', 'danger');
      return;
    }

    if (!this.formData.amount || this.formData.amount <= 0) {
      this.showAlert('Please enter a valid positive payment amount.', 'danger');
      return;
    }

    const isoDate = this.toIsoDate(this.formData.dateInput);
    const mop = this.deriveMoPFromDate(this.formData.dateInput);

    const payload: Partial<ClientPayment> = {
      siteId: this.selectedProjectRef.siteId,
      clientName: this.selectedProjectRef.clientName,
      clientSiteName: this.cleanClientSiteName(this.formData.clientSiteName) || `${this.selectedProjectRef.siteId} : ${this.selectedProjectRef.clientName}`,
      paymentDate: isoDate,
      mop,
      amount: Number(this.formData.amount),
      paymentMode: this.formData.paymentMode || 'Bank Transfer / NEFT',
      remarks: this.formData.remarks || ''
    };

    if (this.isEditingPastRecord && this.editingPaymentId) {
      this.projectService.updatePayment(this.editingPaymentId, payload).subscribe({
        next: (res) => {
          if (res.success) {
            this.showAlert(`Payment for ${res.data.clientName} (${res.data.siteId}) updated to ₹ ${Number(res.data.amount).toLocaleString('en-IN')}. Dashboard synchronized!`, 'success');
            this.isAddingOrEditingPayment = false;
            this.loadClientPayments(this.selectedProjectRef!.siteId);
            this.loadPayments();
            this.loadProjects();
          }
        },
        error: (err) => this.showAlert(err.error?.message || 'Error updating payment', 'danger')
      });
    } else {
      this.projectService.createPayment(payload).subscribe({
        next: (res) => {
          if (res.success) {
            this.showAlert(`Payment of ₹ ${Number(res.data.amount).toLocaleString('en-IN')} for ${res.data.clientName} added! Dashboard Received & Due synchronized.`, 'success');
            this.isAddingOrEditingPayment = false;
            this.loadClientPayments(this.selectedProjectRef!.siteId);
            this.loadPayments();
            this.loadProjects();
          }
        },
        error: (err) => this.showAlert(err.error?.message || 'Error recording payment', 'danger')
      });
    }
  }

  deleteClientPaymentRow(p: ClientPayment): void {
    if (!p.id) return;
    const proj = this.selectedProjectRef || this.projects.find(x => x.siteId === p.siteId);
    const clientName = proj?.clientName || p.clientName || p.siteId;
    if (!this.canDelete()) {
      this.showAlert('You do not have permission to delete payment entries.', 'danger');
      return;
    }
    if (confirm(`Are you sure you want to delete payment of ₹ ${Number(p.amount).toLocaleString('en-IN')} (${p.remarks || 'Installment'}) for ${clientName}?\n\nDashboard Received will be immediately recalculated.`)) {
      this.projectService.deletePayment(p.id).subscribe({
        next: (res) => {
          if (res.success) {
            this.showAlert('Payment removed and Dashboard balance recalculated.', 'success');
            if (this.selectedProjectRef?.siteId) {
              this.loadClientPayments(this.selectedProjectRef.siteId);
            }
            this.loadPayments();
            this.loadProjects();
          }
        },
        error: (err) => this.showAlert(err.error?.message || 'Error deleting payment', 'danger')
      });
    }
  }

  showAlert(text: string, type: 'success' | 'danger'): void {
    this.alertMessage = { text, type };
    this.cdr.markForCheck();
    setTimeout(() => {
      this.alertMessage = null;
      this.cdr.markForCheck();
    }, 6000);
  }

  deleteClientAllPayments(client: Project, event?: Event): void {
    if (event) event.stopPropagation();
    if (!this.canDelete()) {
      this.showAlert('You do not have permission to delete payment entries.', 'danger');
      return;
    }
    if (!client.siteId) return;

    const currentRecv = Number(client.received) || 0;
    if (currentRecv === 0) {
      this.showAlert(`No payments recorded for ${client.clientName} (${client.siteId}) to delete.`, 'danger');
      return;
    }

    const formattedRecv = currentRecv.toLocaleString('en-IN');
    const formattedVal = (Number(client.siteValue) || 0).toLocaleString('en-IN');
    if (confirm(`Are you sure you want to delete all recorded payments (₹ ${formattedRecv}) for ${client.clientName} (${client.siteId})?\n\nThis will reset Received to ₹0 and restore Due to ₹${formattedVal} on the Dashboard.`)) {
      this.projectService.deletePaymentsBySite(client.siteId).subscribe({
        next: (res) => {
          if (res.success) {
            this.showAlert(`All payments for ${client.clientName} removed and dashboard balance recalculated.`, 'success');
            this.loadProjects();
            this.loadPayments();
            if (this.isClientModalOpen && this.selectedProjectRef?.siteId === client.siteId) {
              this.loadClientPayments(client.siteId);
            }
          }
        },
        error: (err) => this.showAlert(err.error?.message || 'Error deleting client payments', 'danger')
      });
    }
  }

  exportAllClientsPdf(): void {
    if (!this.filteredClients.length) {
      this.showAlert('No client records available to export', 'danger');
      return;
    }

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = 297;
    const margin = 12;

    // Header
    doc.setFillColor(15, 118, 110);
    doc.rect(0, 0, pageWidth, 24, 'F');
    doc.setFillColor(245, 158, 11);
    doc.rect(0, 24, pageWidth, 1.2, 'F');

    const totalSiteValue = this.filteredClients.reduce((s, c) => s + (Number(c.siteValue) || 0), 0);
    const totalBilled = this.filteredClients.reduce((s, c) => s + this.getBilledValueForClient(c), 0);
    const totalNonBilled = this.filteredClients.reduce((s, c) => s + this.getNonBilledValueForClient(c), 0);
    const totalReceived = this.filteredClients.reduce((s, c) => s + (Number(c.received) || 0), 0);
    const totalDue = this.filteredClients.reduce((s, c) => s + (Number(c.due) || 0), 0);
    const totalCapacityKw = this.filteredClients.reduce((s, c) => {
      const capStr = this.formatCapacity(c.siteCapacity).toLowerCase();
      const m = capStr.match(/(\d+(?:\.\d+)?)/);
      if (!m) return s;
      const val = parseFloat(m[1]) || 0;
      return s + (capStr.includes('mw') ? val * 1000 : val);
    }, 0);
    const formattedTotalCapacity = `${Number(totalCapacityKw.toFixed(2)).toLocaleString('en-IN')} kW`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    doc.text('SOLAR SATHLOKHAR - CLIENT PAYMENT & DUE RECOVERY LEDGER', margin, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(204, 251, 241);
    doc.text(
      `Unique Clients: ${this.filteredClients.length}  |  Total Capacity: ${formattedTotalCapacity}  |  Total Billed: INR ${totalBilled.toLocaleString('en-IN')}  |  Total Non Billed: INR ${totalNonBilled.toLocaleString('en-IN')}  |  Total Received: INR ${totalReceived.toLocaleString('en-IN')}  |  Total Due: INR ${totalDue.toLocaleString('en-IN')}`,
      margin,
      18
    );

    const headers = [[
      'S.No',
      'Site ID',
      'Client Name',
      'Site Capacity',
      'Location',
      'Site Value (INR)',
      'Billed Value (INR)',
      'Non Billed Value (INR)',
      'Received (INR)',
      'Due Amount (INR)',
      'Status'
    ]];
    const body: any[] = this.filteredClients.map((c, i) => {
      const billedVal = this.getBilledValueForClient(c);
      const nonBilledVal = this.getNonBilledValueForClient(c);
      return [
        i + 1,
        c.siteId || '',
        c.clientName || '',
        this.formatCapacity(c.siteCapacity),
        c.location || '',
        c.siteValue ? Number(c.siteValue).toLocaleString('en-IN') : '0',
        billedVal ? billedVal.toLocaleString('en-IN') : '0',
        nonBilledVal ? nonBilledVal.toLocaleString('en-IN') : '0',
        c.received ? Number(c.received).toLocaleString('en-IN') : '0',
        c.due ? Number(c.due).toLocaleString('en-IN') : '0',
        this.isFullyPaid(c) ? 'Fully Paid' : 'Due Recoverable'
      ];
    });

    // Append Grand Total row at the end of the last PDF page
    body.push([
      '',
      '',
      'GRAND TOTAL',
      formattedTotalCapacity,
      '',
      totalSiteValue.toLocaleString('en-IN'),
      totalBilled.toLocaleString('en-IN'),
      totalNonBilled.toLocaleString('en-IN'),
      totalReceived.toLocaleString('en-IN'),
      totalDue.toLocaleString('en-IN'),
      `${this.filteredClients.length} Sites`
    ]);

    autoTable(doc, {
      head: headers,
      body: body,
      startY: 28,
      margin: { left: margin, right: margin },
      styles: { fontSize: 7.2, cellPadding: 1.8, overflow: 'linebreak' },
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold', fontSize: 7 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { fontStyle: 'bold', cellWidth: 17 },
        2: { cellWidth: 40 },
        3: { halign: 'center', cellWidth: 19 },
        4: { cellWidth: 28 },
        5: { halign: 'right', cellWidth: 26 },
        6: { halign: 'right', cellWidth: 26 },
        7: { halign: 'right', cellWidth: 28 },
        8: { halign: 'right', cellWidth: 26 },
        9: { halign: 'right', cellWidth: 26 },
        10: { halign: 'center', cellWidth: 27 }
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === body.length - 1) {
          data.cell.styles.fillColor = [204, 251, 241];
          data.cell.styles.textColor = [15, 23, 42];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 7.6;
          return;
        }
        if (data.section === 'body' && data.column.index === 10) {
          if (data.cell.raw === 'Fully Paid') {
            data.cell.styles.textColor = [16, 185, 129];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [239, 68, 68];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      }
    });

    const blobUrl = URL.createObjectURL(doc.output('blob'));
    window.open(blobUrl, '_blank');
    doc.save(`Solar_Sathlokhar_Client_Payment_Ledger_${new Date().toISOString().slice(0, 10)}.pdf`);
    this.showAlert('Client Payment Ledger PDF generated successfully!', 'success');
  }

  exportToExcel(): void {
    if (!this.filteredClients || this.filteredClients.length === 0) {
      this.showAlert('No client records available to export to Excel', 'danger');
      return;
    }
    const headers = [
      'S.No',
      'Site ID',
      'Client Name',
      'Site Capacity',
      'Location',
      'Site Value (INR)',
      'Billed Value (INR)',
      'Non Billed Value (INR)',
      'Received (INR)',
      'Due Amount (INR)',
      'Status'
    ];
    const totalSiteValue = this.filteredClients.reduce((s, c) => s + (Number(c.siteValue) || 0), 0);
    const totalBilled = this.filteredClients.reduce((s, c) => s + this.getBilledValueForClient(c), 0);
    const totalNonBilled = this.filteredClients.reduce((s, c) => s + this.getNonBilledValueForClient(c), 0);
    const totalReceived = this.filteredClients.reduce((s, c) => s + (Number(c.received) || 0), 0);
    const totalDue = this.filteredClients.reduce((s, c) => s + (Number(c.due) || 0), 0);
    const totalCapacityKw = this.filteredClients.reduce((s, c) => {
      const capStr = this.formatCapacity(c.siteCapacity).toLowerCase();
      const m = capStr.match(/(\d+(?:\.\d+)?)/);
      if (!m) return s;
      const val = parseFloat(m[1]) || 0;
      return s + (capStr.includes('mw') ? val * 1000 : val);
    }, 0);

    const rows: any[][] = this.filteredClients.map((c, i) => [
      i + 1,
      `"${c.siteId || ''}"`,
      `"${(c.clientName || '').replace(/"/g, '""')}"`,
      `"${this.formatCapacity(c.siteCapacity)}"`,
      `"${(c.location || '').replace(/"/g, '""')}"`,
      c.siteValue || 0,
      this.getBilledValueForClient(c),
      this.getNonBilledValueForClient(c),
      c.received || 0,
      c.due || 0,
      `"${this.isFullyPaid(c) ? 'Fully Paid' : 'Due Recoverable'}"`
    ]);
    rows.push([
      '',
      '',
      '"GRAND TOTAL"',
      `"${Number(totalCapacityKw.toFixed(2))} kW"`,
      '',
      totalSiteValue,
      totalBilled,
      totalNonBilled,
      totalReceived,
      totalDue,
      `"${this.filteredClients.length} Sites"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Client_Payment_Ledger_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.showAlert('Excel/CSV downloaded successfully!', 'success');
  }

  exportBothPdfAndExcel(): void {
    this.exportAllClientsPdf();
    setTimeout(() => {
      this.exportToExcel();
    }, 450);
  }

  exportClientStatementPdf(): void {
    if (!this.selectedProjectRef) return;
    const c = this.selectedProjectRef;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = 210;
    const margin = 14;

    // Header
    doc.setFillColor(2, 132, 199); // Blue
    doc.rect(0, 0, pageWidth, 26, 'F');
    doc.setFillColor(245, 158, 11);
    doc.rect(0, 26, pageWidth, 1.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    doc.text('SOLAR SATHLOKHAR - CLIENT PAYMENT STATEMENT', margin, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(224, 242, 254);
    doc.text(`Client: ${c.clientName}  |  Site ID: ${c.siteId}  |  Date: ${new Date().toLocaleDateString('en-GB')}`, margin, 18);

    // Summary Box
    let currentY = 32;
    autoTable(doc, {
      startY: currentY,
      head: [['Site Contract Value', 'Payment Received', 'Remaining Due Balance', 'Account Status']],
      body: [
        [
          `INR ${(Number(c.siteValue) || 0).toLocaleString('en-IN')}`,
          `INR ${this.clientTotalReceived.toLocaleString('en-IN')}`,
          `INR ${this.clientCurrentDue.toLocaleString('en-IN')}`,
          this.clientCurrentDue <= 0 ? 'Fully Paid' : 'Due Recoverable'
        ]
      ],
      styles: { fontSize: 8.5, cellPadding: 2.5, halign: 'center' },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' }
    });

    const finalYSummary = (doc as any).lastAutoTable.finalY || currentY + 20;
    currentY = finalYSummary + 4;

    if (c.accountNo || c.bankName || c.aadharNo || c.panNo) {
      autoTable(doc, {
        startY: currentY,
        head: [['Account No.', 'Bank Name', 'Aadhar No.', 'PAN No.']],
        body: [[c.accountNo || '-', c.bankName || '-', c.aadharNo || '-', c.panNo || '-']],
        styles: { fontSize: 8.5, cellPadding: 2.2, halign: 'center' },
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' }
      });
      currentY = ((doc as any).lastAutoTable.finalY || currentY + 14) + 6;
    } else {
      currentY += 2;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(2, 132, 199);
    doc.text(`Recorded Installments & Payment History (${this.clientPaymentsList.length} Transactions)`, margin, currentY);
    currentY += 3;

    const installmentHeaders = [['#', 'Date', 'Payment Mode', 'Remarks / Milestone', 'Amount Received (INR)']];
    const installmentBody = this.clientPaymentsList.map((p, idx) => [
      idx + 1,
      p.formattedDate || this.toDisplayDate(p.paymentDate),
      p.paymentMode || 'Bank Transfer',
      p.remarks || '-',
      `INR ${(Number(p.amount) || 0).toLocaleString('en-IN')}`
    ]);

    autoTable(doc, {
      startY: currentY,
      head: installmentHeaders,
      body: installmentBody,
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [2, 132, 199], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        1: { cellWidth: 30 },
        2: { cellWidth: 45 },
        3: { cellWidth: 55 },
        4: { halign: 'right', cellWidth: 40, fontStyle: 'bold', textColor: [16, 185, 129] }
      }
    });

    const blobUrl = URL.createObjectURL(doc.output('blob'));
    window.open(blobUrl, '_blank');
    doc.save(`Solar_Sathlokhar_Statement_${c.siteId}_${(c.clientName || 'Client').replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
    this.showAlert(`Statement for ${c.clientName} generated in PDF!`, 'success');
  }

  get totalPages(): number {
    return Math.ceil(this.filteredClients.length / this.pageSize) || 1;
  }

  changePage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.updateTableWidth();
    }
  }

  // --- PERMISSION CHECKS ---
  isAdmin(): boolean {
    return this.authService.isAdmin();
  }

  canAdd(): boolean {
    return this.authService.canAdd('payment-ledger') || this.authService.canAdd('finance');
  }

  canEdit(): boolean {
    return this.authService.canEdit('payment-ledger') || this.authService.canEdit('finance');
  }

  canDelete(): boolean {
    return this.authService.canDelete('payment-ledger') || this.authService.canDelete('finance');
  }

  clearAllClientPayments(): void {
    if (confirm('Are you sure you want to clear ALL client payment records? This will delete all current payment records so you can upload a clean Excel file.')) {
      this.projectService.clearAllClientPayments().subscribe({
        next: () => {
          this.showAlert('All client payment records cleared successfully.', 'success');
          this.loadProjects();
          this.loadPayments();
        },
        error: (err: any) => {
          this.showAlert('Failed to clear records: ' + (err?.message || 'Error'), 'danger');
        }
      });
    }
  }
}
