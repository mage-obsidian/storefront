// This file is part of the MageObsidian - Checkout project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { describe, it, expect } from "vitest";
import { effectScope, nextTick, reactive } from "vue";
import {
    cartKeyOf,
    leaveSelection,
    PICKUP_CARRIER,
    pickupMethodFor,
    usePickupCarrier,
    type PickupCheckout,
} from "./pickup-carrier.ts";

const PICKUP = pickupMethodFor();
const FLATRATE = { carrier_code: "flatrate", method_code: "flatrate", carrier_title: "Flat Rate" };

function address(overrides: Record<string, unknown> = {}) {
    return {
        prefix: "", firstname: "", middlename: "", lastname: "", suffix: "", company: "",
        street: ["", ""], city: "", region: "", regionId: null, postcode: "", countryId: "US",
        telephone: "", fax: "", vatId: "", ...overrides,
    };
}

const STORE = address({ firstname: "Austin Studio", lastname: "Store", street: ["144 Obsidian Row", ""], city: "Austin", postcode: "78701" });
const PERSONAL = address({ firstname: "Ada", lastname: "Lovelace", street: ["1 Rue", ""], city: "Paris", postcode: "75001", countryId: "FR" });

function destination(carrierCode = PICKUP_CARRIER, shipTo = STORE) {
    return { carrierCode, address: shipTo, extensionAttributes: { pickup_location_code: "austin" } };
}

function fakeCheckout(initial: Partial<PickupCheckout> = {}) {
    const checkout = reactive({
        selectedMethod: null,
        carrierDestination: null,
        shippingAddress: address(),
        sameAsShipping: true,
        selectMethod(method: unknown) {
            checkout.selectedMethod = method as never;
            if (checkout.carrierDestination !== null && checkout.carrierDestination.carrierCode !== (method as { carrier_code: string }).carrier_code) {
                checkout.carrierDestination = null;
            }
        },
        setCarrierDestination(next: unknown) {
            checkout.carrierDestination = next as never;
        },
        ...initial,
    }) as unknown as PickupCheckout;
    return checkout;
}

function within<T>(run: () => T): T {
    return effectScope().run(run) as T;
}

describe("pickupMethodFor", () => {
    it("describes the pickup method of the carrier without asking the rates", () => {
        expect(pickupMethodFor()).toMatchObject({ carrier_code: "instore", method_code: "pickup", amount: 0, available: true });
        expect(pickupMethodFor("custom").carrier_code).toBe("custom");
    });
});

describe("cartKeyOf", () => {
    it("names a cart by the lines it holds, whatever their order", () => {
        expect(cartKeyOf([{ id: 12 }, { id: "7" }])).toBe("12,7");
        expect(cartKeyOf([{ id: "7" }, { id: 12 }])).toBe("12,7");
    });

    it("has no name for an empty cart", () => {
        expect(cartKeyOf([])).toBe("");
        expect(cartKeyOf([{ id: "" }])).toBe("");
    });

    it("tells two carts apart", () => {
        expect(cartKeyOf([{ id: 1 }])).not.toBe(cartKeyOf([{ id: 2 }]));
    });
});

describe("leaveSelection", () => {
    it("moves to the fallback method when there is one", () => {
        const checkout = fakeCheckout({ selectedMethod: PICKUP as never, carrierDestination: destination() as never });

        leaveSelection(checkout, FLATRATE);

        expect(checkout.selectedMethod).toEqual(FLATRATE);
        expect(checkout.carrierDestination).toBeNull();
    });

    it("lets go of the carrier when it is the only one", () => {
        const checkout = fakeCheckout({ selectedMethod: PICKUP as never, carrierDestination: destination() as never });

        leaveSelection(checkout, undefined);

        expect(checkout.selectedMethod).toBeNull();
        expect(checkout.carrierDestination).toBeNull();
    });

    it("can be repeated without effect", () => {
        const checkout = fakeCheckout({ selectedMethod: PICKUP as never });

        leaveSelection(checkout, undefined);
        leaveSelection(checkout, undefined);

        expect(checkout.selectedMethod).toBeNull();
    });
});

describe("usePickupCarrier", () => {
    it("knows when pickup is the selected method and when its store was named", async () => {
        const checkout = fakeCheckout();
        const pickup = within(() => usePickupCarrier(checkout));
        expect(pickup.selected.value).toBe(false);

        checkout.selectMethod(PICKUP as never);
        await nextTick();
        expect(pickup.selected.value).toBe(true);
        expect(pickup.ready.value).toBe(false);

        checkout.setCarrierDestination(destination() as never);
        await nextTick();
        expect(pickup.ready.value).toBe(true);
    });

    it("ignores a destination another carrier named", async () => {
        const checkout = fakeCheckout();
        const pickup = within(() => usePickupCarrier(checkout));

        checkout.selectMethod(FLATRATE as never);
        checkout.setCarrierDestination(destination("flatrate") as never);
        await nextTick();

        expect(pickup.selected.value).toBe(false);
        expect(pickup.ready.value).toBe(false);
        expect(checkout.sameAsShipping).toBe(true);
    });

    it("stops billing from mirroring shipping while pickup is selected", async () => {
        const checkout = fakeCheckout();
        within(() => usePickupCarrier(checkout));

        checkout.selectMethod(PICKUP as never);
        await nextTick();

        expect(checkout.sameAsShipping).toBe(false);
    });

    it("gives billing back what it had when the shopper leaves pickup", async () => {
        const checkout = fakeCheckout();
        within(() => usePickupCarrier(checkout));
        checkout.selectMethod(PICKUP as never);
        await nextTick();

        leaveSelection(checkout, FLATRATE);
        await nextTick();

        expect(checkout.sameAsShipping).toBe(true);
    });

    it("keeps billing separate when the shopper had already separated it", async () => {
        const checkout = fakeCheckout({ sameAsShipping: false });
        within(() => usePickupCarrier(checkout));
        checkout.selectMethod(PICKUP as never);
        await nextTick();

        leaveSelection(checkout, undefined);
        await nextTick();

        expect(checkout.sameAsShipping).toBe(false);
    });

    it("applies billing when pickup was already selected on arrival", () => {
        const checkout = fakeCheckout({ selectedMethod: PICKUP as never });

        within(() => usePickupCarrier(checkout));

        expect(checkout.sameAsShipping).toBe(false);
    });

    it("ships to the store without asking for a personal address", async () => {
        const checkout = fakeCheckout();
        within(() => usePickupCarrier(checkout));

        checkout.selectMethod(PICKUP as never);
        checkout.setCarrierDestination(destination() as never);
        await nextTick();

        expect(checkout.shippingAddress).toMatchObject({ firstname: "Austin Studio", city: "Austin", postcode: "78701" });
    });

    it("gives the shopper's own address back once pickup is left", async () => {
        const checkout = fakeCheckout({ shippingAddress: PERSONAL as never });
        within(() => usePickupCarrier(checkout));
        checkout.selectMethod(PICKUP as never);
        checkout.setCarrierDestination(destination() as never);
        await nextTick();

        leaveSelection(checkout, FLATRATE);
        await nextTick();

        expect(checkout.shippingAddress).toEqual(PERSONAL);
    });

    it("keeps the first personal address through a change of store", async () => {
        const checkout = fakeCheckout({ shippingAddress: PERSONAL as never });
        within(() => usePickupCarrier(checkout));
        checkout.selectMethod(PICKUP as never);
        checkout.setCarrierDestination(destination() as never);
        await nextTick();

        checkout.setCarrierDestination(destination(PICKUP_CARRIER, address({ city: "Houston", postcode: "77002" })) as never);
        await nextTick();
        expect(checkout.shippingAddress.city).toBe("Houston");

        leaveSelection(checkout, undefined);
        await nextTick();
        expect(checkout.shippingAddress).toEqual(PERSONAL);
    });

    it("never writes through to the store's own address object", async () => {
        const checkout = fakeCheckout();
        within(() => usePickupCarrier(checkout));
        const named = destination();

        checkout.selectMethod(PICKUP as never);
        checkout.setCarrierDestination(named as never);
        await nextTick();
        checkout.shippingAddress.street[0] = "Edited";

        expect(named.address.street[0]).toBe("144 Obsidian Row");
    });

    it("seeds billing from the saved address book for a signed-in customer and clears it on leave", async () => {
        const picked: Array<number | null> = [];
        const checkout = fakeCheckout({
            savedAddresses: [
                { id: 10, isDefaultShipping: false },
                { id: 20, isDefaultShipping: true },
            ],
            selectedAddressId: 10,
            selectedBillingAddressId: null,
            billingAddress: address(),
            selectBillingAddress(id: number | null) {
                picked.push(id);
                checkout.selectedBillingAddressId = id;
            },
        });
        within(() => usePickupCarrier(checkout));

        checkout.selectMethod(PICKUP as never);
        await nextTick();

        expect(checkout.sameAsShipping).toBe(false);
        expect(checkout.selectedBillingAddressId).toBe(10);
        expect(picked).toEqual([10]);

        leaveSelection(checkout, FLATRATE);
        await nextTick();

        expect(checkout.sameAsShipping).toBe(true);
        expect(checkout.selectedBillingAddressId).toBeNull();
        expect(picked).toEqual([10, null]);
    });

    it("preserves an already-chosen billing address when switching to pickup", async () => {
        const checkout = fakeCheckout({
            sameAsShipping: false,
            savedAddresses: [{ id: 10, isDefaultShipping: true }],
            selectedBillingAddressId: 10,
            billingAddress: address({ firstname: "Ada", city: "Paris", postcode: "75001" }),
            selectBillingAddress(id: number | null) {
                checkout.selectedBillingAddressId = id;
            },
        });
        within(() => usePickupCarrier(checkout));

        checkout.selectMethod(PICKUP as never);
        await nextTick();
        leaveSelection(checkout, FLATRATE);
        await nextTick();

        expect(checkout.sameAsShipping).toBe(false);
        expect(checkout.selectedBillingAddressId).toBe(10);
    });

    it("seeds billing from the shopper's personal shipping address when no saved addresses exist", async () => {
        const checkout = fakeCheckout({
            shippingAddress: PERSONAL as never,
            billingAddress: address(),
        });
        within(() => usePickupCarrier(checkout));

        checkout.selectMethod(PICKUP as never);
        await nextTick();

        expect(checkout.sameAsShipping).toBe(false);
        expect(checkout.billingAddress).toEqual(PERSONAL);
    });
});
