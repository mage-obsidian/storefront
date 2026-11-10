// This file is part of the MageObsidian - Storefront project.
//
// SPDX-FileCopyrightText: 2026 Jeanmarcos Juarez
// SPDX-License-Identifier: MIT
import { config } from "@vue/test-utils";
import safeHtml from "MageObsidian_ModernFrontend::js/safe-html";

config.global.plugins.push(safeHtml);
