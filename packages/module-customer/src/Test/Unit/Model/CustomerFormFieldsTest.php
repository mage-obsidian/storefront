<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Customer\Test\Unit\Model;

use Magento\Customer\Api\AddressMetadataInterface;
use Magento\Customer\Api\CustomerMetadataInterface;
use Magento\Customer\Api\Data\AttributeMetadataInterface;
use Magento\Customer\Api\Data\OptionInterface;
use Magento\Customer\Api\Data\ValidationRuleInterface;
use Magento\Framework\Exception\NoSuchEntityException;
use MageObsidian\Customer\Model\CustomerFormFields;
use PHPUnit\Framework\TestCase;

class CustomerFormFieldsTest extends TestCase
{
    protected function setUp(): void
    {
        if (!interface_exists(CustomerMetadataInterface::class)) {
            $this->markTestSkipped('Magento framework is not available in this runtime.');
        }
    }

    private function rule(string $name, string $value): ValidationRuleInterface
    {
        $rule = $this->createMock(ValidationRuleInterface::class);
        $rule->method('getName')->willReturn($name);
        $rule->method('getValue')->willReturn($value);

        return $rule;
    }

    private function option(string $value, string $label): OptionInterface
    {
        $option = $this->createMock(OptionInterface::class);
        $option->method('getValue')->willReturn($value);
        $option->method('getLabel')->willReturn($label);

        return $option;
    }

    private function attribute(
        string $code,
        bool $userDefined = true,
        bool $visible = true,
        string $input = 'text',
        array $rules = [],
        array $options = [],
        int $sortOrder = 100,
        bool $required = false
    ): AttributeMetadataInterface {
        $attribute = $this->createMock(AttributeMetadataInterface::class);
        $attribute->method('getAttributeCode')->willReturn($code);
        $attribute->method('getFrontendLabel')->willReturn(ucfirst($code));
        $attribute->method('getFrontendInput')->willReturn($input);
        $attribute->method('isUserDefined')->willReturn($userDefined);
        $attribute->method('isVisible')->willReturn($visible);
        $attribute->method('isRequired')->willReturn($required);
        $attribute->method('getSortOrder')->willReturn($sortOrder);
        $attribute->method('getValidationRules')->willReturn($rules);
        $attribute->method('getOptions')->willReturn($options);

        return $attribute;
    }

    private function fields(array $customerByForm = [], array $addressByForm = []): CustomerFormFields
    {
        $customer = $this->createMock(CustomerMetadataInterface::class);
        $customer->method('getAttributes')->willReturnCallback(
            static fn(string $formCode): array => $customerByForm[$formCode]
                ?? throw new NoSuchEntityException()
        );
        $address = $this->createMock(AddressMetadataInterface::class);
        $address->method('getAttributes')->willReturnCallback(
            static fn(string $formCode): array => $addressByForm[$formCode]
                ?? throw new NoSuchEntityException()
        );

        return new CustomerFormFields($customer, $address);
    }

    public function testReturnsOnlyUserDefinedVisibleAttributes(): void
    {
        $fields = $this->fields([
            'customer_account_edit' => [
                $this->attribute('firstname', userDefined: false),
                $this->attribute('badge_id'),
                $this->attribute('secret_note', visible: false),
            ],
        ]);

        $codes = array_column($fields->forForm('customer_account_edit'), 'code');

        $this->assertSame(['badge_id'], $codes);
    }

    public function testDescribesTheAttributeForARenderer(): void
    {
        $fields = $this->fields([
            'customer_account_edit' => [
                $this->attribute(
                    'badge_id',
                    rules: [
                        $this->rule('min_text_length', '3'),
                        $this->rule('max_text_length', '12'),
                        $this->rule('input_validation', 'alphanumeric'),
                    ],
                    sortOrder: 40,
                    required: true
                ),
            ],
        ]);

        $this->assertSame(
            [[
                'code' => 'badge_id',
                'label' => 'Badge_id',
                'frontendInput' => 'text',
                'required' => true,
                'sortOrder' => 40,
                'inputValidation' => 'alphanumeric',
                'options' => [],
                'minlength' => 3,
                'maxlength' => 12,
            ]],
            $fields->forForm('customer_account_edit')
        );
    }

    public function testOmitsLengthLimitsTheAdminNeverSet(): void
    {
        $fields = $this->fields(['customer_account_edit' => [$this->attribute('badge_id')]]);

        $field = $fields->forForm('customer_account_edit')[0];

        $this->assertArrayNotHasKey('minlength', $field);
        $this->assertArrayNotHasKey('maxlength', $field);
        $this->assertSame('', $field['inputValidation']);
    }

    public function testDropsAMaximumBelowTheMinimum(): void
    {
        $fields = $this->fields([
            'customer_account_edit' => [
                $this->attribute('badge_id', rules: [
                    $this->rule('min_text_length', '10'),
                    $this->rule('max_text_length', '4'),
                ]),
            ],
        ]);

        $field = $fields->forForm('customer_account_edit')[0];

        $this->assertSame(10, $field['minlength']);
        $this->assertArrayNotHasKey('maxlength', $field);
    }

    public function testOffersOptionsForSelectsAndDropsTheBlankOne(): void
    {
        $fields = $this->fields([
            'customer_account_edit' => [
                $this->attribute(
                    'shirt_size',
                    input: 'select',
                    options: [$this->option('', ' '), $this->option('s', 'Small'), $this->option('m', 'Medium')]
                ),
                $this->attribute('note', options: [$this->option('x', 'Ignored')]),
            ],
        ]);

        $byCode = array_column($fields->forForm('customer_account_edit'), null, 'code');

        $this->assertSame(
            [['value' => 's', 'label' => 'Small'], ['value' => 'm', 'label' => 'Medium']],
            $byCode['shirt_size']['options']
        );
        $this->assertSame([], $byCode['note']['options']);
    }

    public function testSkipsInputsThatCannotBeRenderedAsAField(): void
    {
        $fields = $this->fields([
            'customer_account_edit' => [
                $this->attribute('avatar', input: 'file'),
                $this->attribute('street_extra', input: 'multiline'),
                $this->attribute('newsletter_opt', input: 'boolean'),
                $this->attribute('born', input: 'date'),
            ],
        ]);

        $this->assertSame(['born', 'newsletter_opt'], array_column($fields->forForm('customer_account_edit'), 'code'));
    }

    public function testSortsBySortOrderThenCode(): void
    {
        $fields = $this->fields([
            'customer_account_edit' => [
                $this->attribute('zeta', sortOrder: 10),
                $this->attribute('beta', sortOrder: 20),
                $this->attribute('alpha', sortOrder: 20),
            ],
        ]);

        $this->assertSame(['zeta', 'alpha', 'beta'], array_column($fields->forForm('customer_account_edit'), 'code'));
    }

    public function testIsKeyedByFormCodeSoOneFormDoesNotLeakIntoAnother(): void
    {
        $fields = $this->fields([
            'customer_account_edit' => [$this->attribute('nickname')],
            'customer_account_create' => [$this->attribute('referral_code')],
        ]);

        $this->assertSame(['nickname'], array_column($fields->forForm('customer_account_edit'), 'code'));
        $this->assertSame(['referral_code'], array_column($fields->forForm('customer_account_create'), 'code'));
    }

    public function testReadsAddressAttributesForTheAddressEntity(): void
    {
        $fields = $this->fields(
            ['customer_address_edit' => [$this->attribute('customer_side')]],
            ['customer_address_edit' => [$this->attribute('door_code')]]
        );

        $this->assertSame(
            ['door_code'],
            array_column($fields->forForm('customer_address_edit', CustomerFormFields::ENTITY_ADDRESS), 'code')
        );
        $this->assertSame(
            ['customer_side'],
            array_column($fields->forForm('customer_address_edit'), 'code')
        );
    }

    public function testAnUnknownFormOrEntityYieldsNothing(): void
    {
        $fields = $this->fields();

        $this->assertSame([], $fields->forForm('no_such_form'));
        $this->assertSame([], $fields->forForm('customer_account_edit', 'order'));
        $this->assertSame([], $fields->constraintsFor('no_such_form'));
    }

    public function testConstraintsCoverSystemAndCustomVisibleAttributes(): void
    {
        $fields = $this->fields([
            'customer_account_edit' => [
                $this->attribute('firstname', userDefined: false, rules: [$this->rule('max_text_length', '255')]),
                $this->attribute('badge_id', rules: [$this->rule('min_text_length', '3')]),
                $this->attribute('hidden_one', visible: false, rules: [$this->rule('max_text_length', '5')]),
                $this->attribute('plain'),
            ],
        ]);

        $this->assertSame(
            ['firstname' => ['maxlength' => 255], 'badge_id' => ['minlength' => 3]],
            $fields->constraintsFor('customer_account_edit')
        );
    }

    public function testReadsEachFormFromMetadataOnce(): void
    {
        $customer = $this->createMock(CustomerMetadataInterface::class);
        $customer->expects($this->once())->method('getAttributes')->willReturn([$this->attribute('badge_id')]);
        $fields = new CustomerFormFields($customer, $this->createMock(AddressMetadataInterface::class));

        $fields->forForm('customer_account_edit');
        $fields->constraintsFor('customer_account_edit');
        $fields->forForm('customer_account_edit');
    }
}
