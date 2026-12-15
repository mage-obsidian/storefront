<?php
/**
 * This file is part of the MageObsidian - Customer project.
 *
 * SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Customer\Model;

use Magento\Customer\Api\AddressMetadataInterface;
use Magento\Customer\Api\CustomerMetadataInterface;
use Magento\Customer\Api\Data\AttributeMetadataInterface;
use Magento\Customer\Api\Data\OptionInterface;
use Magento\Customer\Api\Data\ValidationRuleInterface;
use Throwable;

class CustomerFormFields
{
    public const string ENTITY_CUSTOMER = 'customer';
    public const string ENTITY_ADDRESS = 'address';

    private const array SUPPORTED_INPUTS = ['text', 'textarea', 'select', 'multiselect', 'boolean', 'date'];
    private const array OPTION_INPUTS = ['select', 'multiselect'];
    private const string MIN_LENGTH_RULE = 'min_text_length';
    private const string MAX_LENGTH_RULE = 'max_text_length';
    private const string INPUT_VALIDATION_RULE = 'input_validation';

    private array $attributes = [];

    public function __construct(
        private readonly CustomerMetadataInterface $customerMetadata,
        private readonly AddressMetadataInterface $addressMetadata
    ) {
    }

    public function forForm(string $formCode, string $entityType = self::ENTITY_CUSTOMER): array
    {
        $fields = [];
        foreach ($this->attributesFor($formCode, $entityType) as $attribute) {
            if (!$this->isRenderable($attribute)) {
                continue;
            }
            $fields[] = $this->describe($attribute);
        }

        usort($fields, static fn(array $a, array $b): int => [$a['sortOrder'], $a['code']] <=> [$b['sortOrder'], $b['code']]);

        return $fields;
    }

    public function constraintsFor(string $formCode, string $entityType = self::ENTITY_CUSTOMER): array
    {
        $constraints = [];
        foreach ($this->attributesFor($formCode, $entityType) as $attribute) {
            if (!$attribute->isVisible()) {
                continue;
            }
            $limits = $this->lengthLimits($attribute);
            if ($limits !== []) {
                $constraints[$attribute->getAttributeCode()] = $limits;
            }
        }

        return $constraints;
    }

    private function isRenderable(AttributeMetadataInterface $attribute): bool
    {
        return $attribute->isUserDefined()
            && $attribute->isVisible()
            && in_array((string)$attribute->getFrontendInput(), self::SUPPORTED_INPUTS, true);
    }

    private function describe(AttributeMetadataInterface $attribute): array
    {
        $input = (string)$attribute->getFrontendInput();
        $rules = $this->rules($attribute);

        return [
            'code' => (string)$attribute->getAttributeCode(),
            'label' => (string)$attribute->getFrontendLabel(),
            'frontendInput' => $input,
            'required' => (bool)$attribute->isRequired(),
            'sortOrder' => (int)$attribute->getSortOrder(),
            'inputValidation' => $rules[self::INPUT_VALIDATION_RULE] ?? '',
            'options' => in_array($input, self::OPTION_INPUTS, true) ? $this->options($attribute) : [],
        ] + $this->lengthLimits($attribute);
    }

    private function lengthLimits(AttributeMetadataInterface $attribute): array
    {
        $rules = $this->rules($attribute);
        $limits = [];
        $min = (int)($rules[self::MIN_LENGTH_RULE] ?? 0);
        $max = (int)($rules[self::MAX_LENGTH_RULE] ?? 0);
        if ($min > 0) {
            $limits['minlength'] = $min;
        }
        if ($max > 0 && $max >= $min) {
            $limits['maxlength'] = $max;
        }

        return $limits;
    }

    private function rules(AttributeMetadataInterface $attribute): array
    {
        $rules = [];
        foreach ($attribute->getValidationRules() ?? [] as $rule) {
            if ($rule instanceof ValidationRuleInterface) {
                $rules[(string)$rule->getName()] = (string)$rule->getValue();
            }
        }

        return $rules;
    }

    private function options(AttributeMetadataInterface $attribute): array
    {
        $options = [];
        foreach ($attribute->getOptions() ?? [] as $option) {
            if (!$option instanceof OptionInterface || trim((string)$option->getValue()) === '') {
                continue;
            }
            $options[] = ['value' => (string)$option->getValue(), 'label' => (string)$option->getLabel()];
        }

        return $options;
    }

    private function attributesFor(string $formCode, string $entityType): array
    {
        $key = $entityType . ':' . $formCode;
        if (!isset($this->attributes[$key])) {
            $this->attributes[$key] = $this->load($formCode, $entityType);
        }

        return $this->attributes[$key];
    }

    private function load(string $formCode, string $entityType): array
    {
        $metadata = match ($entityType) {
            self::ENTITY_CUSTOMER => $this->customerMetadata,
            self::ENTITY_ADDRESS => $this->addressMetadata,
            default => null,
        };
        if ($metadata === null) {
            return [];
        }

        try {
            return array_values($metadata->getAttributes($formCode));
        } catch (Throwable) {
            return [];
        }
    }
}
