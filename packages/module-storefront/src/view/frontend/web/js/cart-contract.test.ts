// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { CART_DOMAIN, CartOperation } from './cart-contract';
import { CART_DOMAIN as reexportedDomain, CartOperation as reexportedOperation } from './useCart';

describe('cart contract', () => {
    it('names the cart domain and its operations', () => {
        expect(CART_DOMAIN).toBe('cart');
        expect(CartOperation).toEqual({ Add: 'add', UpdateQty: 'update_qty', RemoveItem: 'remove_item' });
    });

    it('stays exported from useCart', () => {
        expect(reexportedDomain).toBe(CART_DOMAIN);
        expect(reexportedOperation).toBe(CartOperation);
    });
});
