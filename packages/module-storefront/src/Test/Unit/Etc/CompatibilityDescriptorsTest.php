<?php
/**
 * This file is part of the MageObsidian - Storefront project.
 *
 * SPDX-FileCopyrightText: 2024 Jeanmarcos Juarez
 * SPDX-License-Identifier: MIT
 */
declare(strict_types=1);

namespace MageObsidian\Storefront\Test\Unit\Etc;

use DOMDocument;
use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

class CompatibilityDescriptorsTest extends TestCase
{
    private const string DESCRIPTOR_SCHEMA = <<<'XSD'
<?xml version="1.0"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" elementFormDefault="qualified">
    <xs:simpleType name="moduleNameType">
        <xs:restriction base="xs:string">
            <xs:pattern value="[A-Z][A-Za-z0-9]*_[A-Z][A-Za-z0-9]*"/>
        </xs:restriction>
    </xs:simpleType>
    <xs:element name="config">
        <xs:complexType>
            <xs:sequence>
                <xs:element name="features">
                    <xs:complexType>
                        <xs:sequence>
                            <xs:element name="compatibility" type="xs:boolean" minOccurs="1" maxOccurs="1"/>
                            <xs:element name="universal" type="xs:boolean" minOccurs="0" maxOccurs="1"/>
                        </xs:sequence>
                    </xs:complexType>
                </xs:element>
                <xs:element name="covers" minOccurs="0" maxOccurs="1">
                    <xs:complexType>
                        <xs:sequence>
                            <xs:element name="module" minOccurs="1" maxOccurs="unbounded">
                                <xs:complexType>
                                    <xs:attribute name="name" type="moduleNameType" use="required"/>
                                </xs:complexType>
                            </xs:element>
                        </xs:sequence>
                    </xs:complexType>
                </xs:element>
                <xs:element name="adopts" minOccurs="0" maxOccurs="unbounded">
                    <xs:complexType>
                        <xs:attribute name="module" type="moduleNameType" use="required"/>
                    </xs:complexType>
                </xs:element>
            </xs:sequence>
        </xs:complexType>
    </xs:element>
</xs:schema>
XSD;

    private const array EE_MODULES = [
        'Magento_AdminUiSdkCustomFees',
        'Magento_AdvancedCheckout',
        'Magento_AsyncOrder',
        'Magento_Banner',
        'Magento_CatalogEvent',
        'Magento_CatalogPermissions',
        'Magento_CheckoutAddressSearch',
        'Magento_CheckoutStaging',
        'Magento_CustomerBalance',
        'Magento_CustomerCustomAttributes',
        'Magento_GiftCard',
        'Magento_GiftCardAccount',
        'Magento_GiftRegistry',
        'Magento_GiftWrapping',
        'Magento_GoogleTagManager',
        'Magento_Invitation',
        'Magento_LayeredNavigationStaging',
        'Magento_LoginAsCustomerLogging',
        'Magento_MultipleWishlist',
        'Magento_PersistentHistory',
        'Magento_Reward',
        'Magento_Rma',
        'Magento_SearchStaging',
        'Magento_Staging',
        'Magento_TargetRule',
        'Magento_VersionsCms',
        'Magento_WebsiteRestriction',
    ];

    public function testEveryStorefrontModuleDescriptorValidatesAndAvoidsEnterpriseModules(): void
    {
        $packagesDir = dirname(__DIR__, 5);
        $descriptors = glob($packagesDir . '/module-*/src/etc/mage_obsidian_compatibility.xml') ?: [];
        $this->assertNotEmpty($descriptors);

        $seenCovers = [];
        $adoptedModules = [];

        foreach ($descriptors as $descriptorPath) {
            $dom = new DOMDocument();
            $this->assertTrue($dom->load($descriptorPath), 'Failed to load ' . $descriptorPath);
            $this->assertTrue(
                $dom->schemaValidateSource(self::DESCRIPTOR_SCHEMA),
                'Schema validation failed for ' . $descriptorPath
            );

            foreach ($dom->getElementsByTagName('module') as $moduleNode) {
                $name = $moduleNode->getAttribute('name');
                $this->assertNotContains($name, self::EE_MODULES, $descriptorPath . ' references EE module ' . $name);
                $this->assertArrayNotHasKey(
                    $name,
                    $seenCovers,
                    sprintf('%s duplicates coverage of %s already in %s', $descriptorPath, $name, $seenCovers[$name] ?? '')
                );
                $seenCovers[$name] = $descriptorPath;
            }

            foreach ($dom->getElementsByTagName('adopts') as $adoptsNode) {
                $adopted = $adoptsNode->getAttribute('module');
                $this->assertNotContains($adopted, self::EE_MODULES);
                $adoptedModules[$adopted] = true;
            }
        }

        $this->assertArrayHasKey('Magento_Catalog', $seenCovers);
        $this->assertArrayHasKey('Magento_Checkout', $seenCovers);
        $this->assertArrayHasKey('Magento_Customer', $seenCovers);
        $this->assertArrayHasKey('Magento_Theme', $seenCovers);
        $this->assertArrayHasKey('Magento_Widget', $adoptedModules);

        $this->assertAdoptedModulesAreRequireJsFree(array_keys($adoptedModules), dirname($packagesDir));
    }

    private function assertAdoptedModulesAreRequireJsFree(array $adoptedModules, string $repoRoot): void
    {
        $vendorRoots = glob($repoRoot . '/tools/ci-php/vendor/mage-os/module-*') ?: [];
        $moduleDirs = [];
        foreach ($vendorRoots as $vendorDir) {
            $moduleXml = $vendorDir . '/etc/module.xml';
            if (!is_file($moduleXml)) {
                continue;
            }
            $contents = (string)file_get_contents($moduleXml);
            if (preg_match('/<module\s+name="([^"]+)"/', $contents, $match) === 1) {
                $moduleDirs[$match[1]] = $vendorDir;
            }
        }

        foreach ($adoptedModules as $moduleName) {
            if (!isset($moduleDirs[$moduleName])) {
                continue;
            }
            foreach (['view/frontend', 'view/base'] as $area) {
                $viewDir = $moduleDirs[$moduleName] . '/' . $area;
                if (!is_dir($viewDir)) {
                    continue;
                }
                $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($viewDir));
                foreach ($iterator as $file) {
                    if (!$file->isFile()) {
                        continue;
                    }
                    $this->assertNotSame(
                        'requirejs-config.js',
                        $file->getFilename(),
                        $moduleName . ' ships requirejs-config.js in ' . $area
                    );
                    $ext = strtolower($file->getExtension());
                    if (in_array($ext, ['phtml', 'js', 'html', 'xml'], true)) {
                        $source = (string)file_get_contents($file->getPathname());
                        $this->assertStringNotContainsString('x-magento-init', $source);
                        $this->assertStringNotContainsString('data-mage-init', $source);
                        $this->assertStringNotContainsString('define(', $source);
                    }
                }
            }
        }
    }
}
