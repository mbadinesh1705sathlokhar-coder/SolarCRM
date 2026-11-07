import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css']
})
export class SidebarComponent {
  private router = inject(Router);
  public authService = inject(AuthService);

  isSalesOpen = false;
  isFinancesOpen = false;
  isExpensesLedgerOpen = false;
  isBillingOpen = false;
  isActivityOpen = false;
  isOfficeOpen = false;
  isInventoryOpen = false;

  constructor() {
    const url = this.router.url;
    if (url.includes('billing')) this.isBillingOpen = true;
    if (url.includes('sales')) this.isSalesOpen = true;
    if (url.includes('payment-ledger') || url.includes('vendor-ledger') || url.includes('expense-ledger')) this.isFinancesOpen = true;
    if (url.includes('activity') || url.includes('meetings') || url.includes('calls') || url.includes('tasks') || url.includes('site-plan')) this.isActivityOpen = true;
    if (url.includes('inventory')) this.isInventoryOpen = true;
    if (url.includes('office')) this.isOfficeOpen = true;
  }

  toggleSales(): void {
    this.isSalesOpen = !this.isSalesOpen;
  }

  toggleFinances(): void {
    this.isFinancesOpen = !this.isFinancesOpen;
  }

  toggleExpensesLedger(): void {
    this.isExpensesLedgerOpen = !this.isExpensesLedgerOpen;
  }

  toggleBilling(): void {
    this.isBillingOpen = !this.isBillingOpen;
  }

  toggleActivity(): void {
    this.isActivityOpen = !this.isActivityOpen;
  }

  toggleOffice(): void {
    this.isOfficeOpen = !this.isOfficeOpen;
  }

  toggleInventory(): void {
    this.isInventoryOpen = !this.isInventoryOpen;
  }

  onActivityClick(item: string): void {
    if (item === 'Logout') {
      this.authService.logout();
    }
  }
}
