const fs = require('fs');

const filePath = 'client/src/app/components/billing/invoice-billing/invoice-billing.component.ts';
let content = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');

// 1. Add getClientType method
const methodTarget = '  getResolvedSpId(rec: InvoiceBillingRecord): string {';
const methodReplacement = `  getClientType(rec: InvoiceBillingRecord): string {
    const spId = this.getResolvedSpId(rec);
    let matched = this.projects.find(p => p.siteId === spId);
    if (!matched && rec.clientName) {
      matched = this.findProjectByClient(rec.clientName);
    }
    return matched?.clientType || 'Individual';
  }

  getResolvedSpId(rec: InvoiceBillingRecord): string {`;

if (content.includes(methodTarget)) {
  content = content.replace(methodTarget, methodReplacement);
  console.log('Added getClientType method.');
}

// 2. Add Client Type column in Table Header
const oldTh = `                <th style="width: 200px;">Client Name</th>
                <th style="width: 135px;" class="text-center">Invoice Type</th>`;

const newTh = `                <th style="width: 200px;">Client Name</th>
                <th style="width: 130px;" class="text-center">Client Type</th>
                <th style="width: 135px;" class="text-center">Invoice Type</th>`;

if (content.includes(oldTh)) {
  content = content.replace(oldTh, newTh);
  console.log('Added Client Type th header.');
}

// 3. Add Client Type cell in Table Body
const oldTd = `                <!-- 5. Client Name (Clickable to Edit) -->
                <td>
                  <a href="javascript:void(0)"
                     class="fw-bold text-dark text-decoration-none name-edit-link"
                     style="font-size: 0.78rem;"
                     (click)="openEditInvoiceRecordModal(rec)"
                     title="Click Client Name to edit invoice details">
                    {{ rec.clientName }}
                  </a>
                </td>

                <!-- 6. Invoice Type [Material Supply, I&C Work] -->`;

const newTd = `                <!-- 5. Client Name (Clickable to Edit) -->
                <td>
                  <a href="javascript:void(0)"
                     class="fw-bold text-dark text-decoration-none name-edit-link"
                     style="font-size: 0.78rem;"
                     (click)="openEditInvoiceRecordModal(rec)"
                     title="Click Client Name to edit invoice details">
                    {{ rec.clientName }}
                  </a>
                </td>

                <!-- Client Type (fetched from Awarded Sites / Project Master) -->
                <td class="text-center">
                  <span class="badge rounded-pill px-2.5 py-1 fw-semibold font-mono border"
                        [ngClass]="getClientType(rec) === 'Company' || getClientType(rec) === 'Institutional' ? 'bg-primary-subtle text-primary border-primary-subtle' : 'bg-light text-dark'"
                        style="font-size: 0.73rem;">
                    {{ getClientType(rec) }}
                  </span>
                </td>

                <!-- 6. Invoice Type [Material Supply, I&C Work] -->`;

if (content.includes(oldTd)) {
  content = content.replace(oldTd, newTd);
  console.log('Added Client Type td body.');
}

// 4. In Step 2 Block 1: make Name of Product editable input with datalist
const oldSelect1 = `                              <!-- BOM Dropdown from Add List -->
                              <select class="form-select form-select-sm fw-semibold"
                                      style="font-size: 0.8rem;"
                                      [(ngModel)]="item.productName"
                                      (change)="onBomMaterialSelect(item)">
                                <option value="">-- Select Product / Service (BOM) --</option>
                                <option *ngIf="item.productName && !isProductInOptions(item.productName)" [value]="item.productName">
                                  {{ item.productName }}
                                </option>
                                <option *ngFor="let opt of bomProductOptions" [value]="opt.label">
                                  {{ opt.label }}
                                </option>
                              </select>`;

const newSelect1 = `                              <!-- Editable Name of Product / Service with BOM Autocomplete -->
                              <div class="position-relative">
                                <input type="text"
                                       class="form-control form-control-sm fw-semibold shadow-xs"
                                       style="font-size: 0.82rem;"
                                       [(ngModel)]="item.productName"
                                       (input)="onBomMaterialSelect(item)"
                                       (change)="onBomMaterialSelect(item)"
                                       [attr.list]="'bomProductOptionsList_' + idx"
                                       placeholder="Type or select Product / Service...">
                                <datalist [id]="'bomProductOptionsList_' + idx">
                                  <option *ngFor="let opt of bomProductOptions" [value]="opt.label">
                                    {{ opt.label }} (HSN: {{ opt.hsnSac }})
                                  </option>
                                </datalist>
                              </div>`;

if (content.includes(oldSelect1)) {
  content = content.replace(oldSelect1, newSelect1);
  console.log('Made Block 1 Product Name editable.');
}

// 5. In Tax Invoice Form Table: make Name of Product editable
const oldSelect2 = `                          <select class="form-select form-select-sm py-1 fw-semibold"
                                  style="font-size: 0.74rem;"
                                  [(ngModel)]="item.productName"
                                  (change)="onBomMaterialSelect(item)">
                            <option value="">-- Select BOM Material / Service --</option>
                            <option *ngIf="item.productName && !isProductInOptions(item.productName)" [value]="item.productName">
                              {{ item.productName }}
                            </option>
                            <option *ngFor="let opt of bomProductOptions" [value]="opt.label">
                              {{ opt.label }}
                            </option>
                          </select>`;

const newSelect2 = `                          <div class="position-relative">
                            <input type="text"
                                   class="inv-inline-input fw-semibold"
                                   style="font-size: 0.76rem;"
                                   [(ngModel)]="item.productName"
                                   (input)="onBomMaterialSelect(item)"
                                   (change)="onBomMaterialSelect(item)"
                                   [attr.list]="'bomProductOptionsList2_' + idx"
                                   placeholder="Enter product or service name...">
                            <datalist [id]="'bomProductOptionsList2_' + idx">
                              <option *ngFor="let opt of bomProductOptions" [value]="opt.label">
                                {{ opt.label }}
                              </option>
                            </datalist>
                          </div>`;

if (content.includes(oldSelect2)) {
  content = content.replace(oldSelect2, newSelect2);
  console.log('Made Form Table Product Name editable.');
}

fs.writeFileSync(filePath, content, 'utf8');
console.log('Updated invoice-billing.component.ts successfully.');
