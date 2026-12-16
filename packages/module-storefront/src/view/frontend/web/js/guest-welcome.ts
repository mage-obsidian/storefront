// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { customerSections } from 'MageObsidian_ModernFrontend::js/customer-sections';

const welcome = document.querySelector<HTMLElement>('[data-guest-welcome]');

if (welcome) {
    customerSections().watchSections(['customer'], ({ customer }) => {
        welcome.hidden = Boolean(customer?.firstname);
    });
}
