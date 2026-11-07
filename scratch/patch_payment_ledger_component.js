const fs = require('fs');

const filePath = 'client/src/app/components/payment-ledger/payment-ledger.component.ts';
let content = fs.readFileSync(filePath, 'utf8');

// Fix 1: Date swap in normalizeToIsoDate
const oldDateSnippet = `        if (!isNaN(jsDate.getTime())) {
          const yyyy = jsDate.getUTCFullYear();
          let m = jsDate.getUTCMonth() + 1;
          let d = jsDate.getUTCDate();
          if (d <= 12) {
            const temp = m;
            m = d;
            d = temp;
          }
          const mm = String(m).padStart(2, '0');
          const dd = String(d).padStart(2, '0');
          return \`\${yyyy}-\${mm}-\${dd}\`;
        }`;

const newDateSnippet = `        if (!isNaN(jsDate.getTime())) {
          const yyyy = jsDate.getUTCFullYear();
          const mm = String(jsDate.getUTCMonth() + 1).padStart(2, '0');
          const dd = String(jsDate.getUTCDate()).padStart(2, '0');
          return \`\${yyyy}-\${mm}-\${dd}\`;
        }`;

// Standardize line endings temporarily for replacement
content = content.replace(/\r\n/g, '\n');

if (content.includes(oldDateSnippet)) {
  content = content.replace(oldDateSnippet, newDateSnippet);
  console.log('Fixed date snippet successfully.');
} else {
  console.log('Old date snippet not found.');
}

// Fix 2: onExcelFileSelected
const onExcelStart = '  onExcelFileSelected(event: any): void {';
const onExcelEnd = '  closeExcelModal(): void {';

const startIdx = content.indexOf(onExcelStart);
const endIdx = content.indexOf(onExcelEnd);

if (startIdx === -1 || endIdx === -1) {
  console.error('Could not find onExcelFileSelected boundaries');
  process.exit(1);
}

const newOnExcel = `  onExcelFileSelected(event: any): void {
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

            if (siteId.startsWith('#') || /^\\d{5}$/.test(siteId)) {
              siteId = '';
            }
            if (clientSiteName.startsWith('#') || /^\\d{5}$/.test(clientSiteName)) {
              clientSiteName = '';
            }

            const spFromSiteId = siteId.match(/SP[-_\\s]*(\\d+)/i);
            const spFromClientSite = clientSiteName.match(/SP[-_\\s]*(\\d+)/i);
            if (spFromSiteId) {
              siteId = \`SP\${spFromSiteId[1]}\`;
            } else if (spFromClientSite) {
              siteId = \`SP\${spFromClientSite[1]}\`;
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
              clientSiteName: clientSiteName || \`\${siteId} : \${clientName}\`,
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

        console.log(\`[Excel Upload] Selected sheet "\${best.sheetName}" with \${paymentsBatch.length} payment transactions.\`);
        this.showAlert(\`Syncing \${paymentsBatch.length} client payment records from "\${best.sheetName}"...\`, 'success');

        const res = await lastValueFrom(this.projectService.bulkUploadPayments(paymentsBatch, true));
        this.projectService.clearCache();
        this.loadProjects();
        this.loadPayments();
        this.showAlert(res?.message || \`Successfully synced all \${paymentsBatch.length} client payment transaction records from Excel sheet "\${best.sheetName}"!\`, 'success');
        event.target.value = '';
      } catch (err: any) {
        console.error('Error parsing Excel payment file:', err);
        this.showAlert('Failed to read Excel file: ' + err.message, 'danger');
        event.target.value = '';
      }
    };

    reader.readAsArrayBuffer(file);
  }

`;

content = content.substring(0, startIdx) + newOnExcel + content.substring(endIdx);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Updated payment-ledger.component.ts successfully.');
