// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
export const CART_DOMAIN = 'cart';

export const CartOperation = {
    Add: 'add',
    UpdateQty: 'update_qty',
    RemoveItem: 'remove_item',
} as const;

export type CartOperation = (typeof CartOperation)[keyof typeof CartOperation];
