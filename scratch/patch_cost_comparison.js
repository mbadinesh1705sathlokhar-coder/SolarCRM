const fs = require('fs');

const filePath = 'client/src/app/components/billing/cost-comparison/cost-comparison.component.ts';
let content = fs.readFileSync(filePath, 'utf8');

// Normalize CRLF to LF
content = content.replace(/\r\n/g, '\n');

// 1. Add MasterListService import
if (!content.includes('MasterListService')) {
  content = content.replace(
    "import { ProjectService } from '../../../services/project.service';",
    "import { ProjectService } from '../../../services/project.service';\nimport { MasterListService } from '../../../services/master-list.service';"
  );
}

// 2. Update projectOptionsList datalist in template
const oldDatalist = `<datalist id="projectOptionsList">
        <option value="Residential Sites"></option>
        <option value="Commercial Sites"></option>
        <option value="Industrial Sites"></option>
        <option value="Ground Mount Sites"></option>
      </datalist>`;

const newDatalist = `<datalist id="projectOptionsList">
        <option value="Residential Sites"></option>
        <option value="Commercial Sites"></option>
        <option value="All Sites"></option>
        <option value="Others"></option>
      </datalist>`;

if (content.includes(oldDatalist)) {
  content = content.replace(oldDatalist, newDatalist);
}

// 3. Update Unit column in table to be a select from Add List UOM Measurements
const oldUnitCol = `                  <!-- Unit -->
                  <td class="text-center">
                    <input type="text"
                           class="form-control form-control-sm text-center border-0 p-0 bg-transparent font-mono"
                           [(ngModel)]="row.unit"
                           placeholder="Nos">
                  </td>`;

const newUnitCol = `                  <!-- Unit (from Add List UOM Measurements) -->
                  <td class="text-center p-1" style="width: 75px;">
                    <select class="form-select form-select-sm text-center border-0 p-0 bg-transparent font-mono fw-semibold cursor-pointer shadow-none"
                            style="font-size: 0.82rem; text-align-last: center;"
                            [(ngModel)]="row.unit">
                      <option *ngFor="let u of uomOptions" [value]="u">{{ u }}</option>
                      <option *ngIf="row.unit && !uomOptions.includes(row.unit)" [value]="row.unit">{{ row.unit }}</option>
                    </select>
                  </td>`;

if (content.includes(oldUnitCol)) {
  content = content.replace(oldUnitCol, newUnitCol);
}

// 4. Add Description / Comments textarea before Footer Signatures
const oldFooterSig = `          <!-- Footer Signatures (Matching Screenshot 4) -->
          <div class="d-flex justify-content-between align-items-center mt-5 pt-3 border-top border-dark font-mono fw-bold">`;

const newFooterSig = `          <!-- Description / Comments Section (Matching Requirement) -->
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
          <div class="d-flex justify-content-between align-items-center mt-4 pt-3 border-top border-dark font-mono fw-bold">`;

if (content.includes(oldFooterSig)) {
  content = content.replace(oldFooterSig, newFooterSig);
}

// 5. Update Class Properties and Methods
// Look for `export class CostComparisonComponent implements OnInit {`
const classStart = 'export class CostComparisonComponent implements OnInit {';
const classStartIdx = content.indexOf(classStart);

if (classStartIdx === -1) {
  console.error('Could not find class start');
  process.exit(1);
}

// Replace class definition up to ngOnInit
const oldPropsTarget = `  private http = inject(HttpClient);
  private vendorLedgerService = inject(VendorLedgerService);
  private projectService = inject(ProjectService);
  private cdr = inject(ChangeDetectorRef);

  private apiUrl = 'http://localhost:2000/api/billing/cost-comparisons';
  private storageKey = 'solar_cost_comparison_v1';

  projectName = 'Commercial Sites';
  projectConfigOptions: string[] = ['Commercial Sites', 'Residential Sites', 'Others'];
  selectedProjectConfig: string = 'Commercial Sites';
  customProjectName: string = '';
  comparisonDate = this.getTodayFormatted();

  preparedBy = 'DINESH KUMAR';
  approvedBy = 'K KARTHIKEYAN';

  saving = false;
  savedNotice = false;

  vendorList: (OfficeVendor & { contactNo?: string })[] = [];
  clientPaymentOptions: { key: string; clientName: string; siteId: string; amount: number }[] = [];

  vendors: VendorColumn[] = [
    { id: 'v1', name: 'DAHANUKAR', contact: '9049103252', rank: 'L1' },
    { id: 'v2', name: 'VRM Structures', contact: '', rank: 'L2' },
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
    this.comparisonDate = this.getTodayFormatted();
    this.loadVendors();
    this.loadClientsAndPayments();
    this.loadSavedOrSampleComparison();
  }`;

const newPropsTarget = `  private http = inject(HttpClient);
  private vendorLedgerService = inject(VendorLedgerService);
  private projectService = inject(ProjectService);
  private masterListService = inject(MasterListService);
  private cdr = inject(ChangeDetectorRef);

  private apiUrl = 'http://localhost:2000/api/billing/cost-comparisons';
  private storageKey = 'solar_cost_comparison_v1';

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
                const t = (l.title || '').toLowerCase().replace(/[\s_-]+/g, '');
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
  }`;

if (content.includes(oldPropsTarget)) {
  content = content.replace(oldPropsTarget, newPropsTarget);
  console.log('Replaced class properties and ngOnInit successfully');
} else {
  console.error('Could not find oldPropsTarget');
  process.exit(1);
}

// 6. Update addMaterialRow to use uomOptions[0] and clean rates
const oldAddRow = `    this.materials.push({
      id: 'm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      sNo: nextSNo,
      name: '',
      unit: 'Nos',
      qty: 1,
      rates,
      amounts
    });`;

const newAddRow = `    this.materials.push({
      id: 'm_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      sNo: nextSNo,
      name: '',
      unit: this.uomOptions[0] || 'Nos',
      qty: null as any,
      rates,
      amounts
    });`;

if (content.includes(oldAddRow)) {
  content = content.replace(oldAddRow, newAddRow);
}

// 7. Update saveComparison payload to include commentsDescription
const oldSavePayload = `    const payload = {
      projectName: this.projectName,
      comparisonDate: this.comparisonDate,
      vendors: this.vendors,
      materials: this.materials,
      terms: this.terms,
      clientPayments: this.clientPayments,
      preparedBy: this.preparedBy,
      approvedBy: this.approvedBy
    };`;

const newSavePayload = `    const payload = {
      projectName: this.projectName,
      comparisonDate: this.comparisonDate,
      vendors: this.vendors,
      materials: this.materials,
      terms: this.terms,
      clientPayments: this.clientPayments,
      preparedBy: this.preparedBy,
      approvedBy: this.approvedBy,
      commentsDescription: this.commentsDescription
    };`;

if (content.includes(oldSavePayload)) {
  content = content.replace(oldSavePayload, newSavePayload);
}

// 8. Update exportToExcel to include commentsDescription
const oldExcelTerms = `    // Terms
    this.terms.forEach(t => {
      const r = [t.sNo, t.termName, '', ''];
      this.vendors.forEach(v => {
        r.push(t.values[v.id] || '-', '');
      });
      rowsData.push(r);
    });

    rowsData.push([]);
    rowsData.push([\`Prepared By : \${this.preparedBy}\`, '', '', '', \`APPROVED BY : \${this.approvedBy}\`]);`;

const newExcelTerms = `    // Terms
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
    rowsData.push([\`Prepared By : \${this.preparedBy}\`, '', '', '', \`APPROVED BY : \${this.approvedBy}\`]);`;

if (content.includes(oldExcelTerms)) {
  content = content.replace(oldExcelTerms, newExcelTerms);
}

// 9. Update exportToPdf to render commentsDescription
const oldPdfFinal = `    let finalY = (doc as any).lastAutoTable.finalY + 6;

    // Signatures Line
    if (finalY + 15 > pageH - margin) {
      doc.addPage();
      finalY = margin + 10;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(\`Prepared By  \${this.preparedBy}\`, margin + 2, finalY);
    doc.text(\`APPROVED BY  \${this.approvedBy}\`, pageW - margin - 2, finalY, { align: 'right' });`;

const newPdfFinal = `    let finalY = (doc as any).lastAutoTable.finalY + 5;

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
    doc.text(\`Prepared By  \${this.preparedBy}\`, margin + 2, finalY + 4);
    doc.text(\`APPROVED BY  \${this.approvedBy}\`, pageW - margin - 2, finalY + 4, { align: 'right' });`;

if (content.includes(oldPdfFinal)) {
  content = content.replace(oldPdfFinal, newPdfFinal);
}

fs.writeFileSync(filePath, content, 'utf8');
console.log('Successfully patched cost-comparison.component.ts');
