import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import {
  PLATFORM_CONTROL_PLANE_MODULES,
  REPOSITORY_MODULE_PAGES,
  platformModuleReadiness,
} from "@/lib/platformModuleReadiness";
import { DEFAULT_MODULE_NAVIGATION } from "@/lib/defaultModuleNavigation";

export async function GET(request: Request) {
  try {
    const auth = await requirePlatformOwner(request);
    if ("response" in auth) return auth.response;

    const admin = platformAdminClient();
    const [organizations, catalog, assignments] = await Promise.all([
      admin.from("organizations").select("id,name,code,status").eq("status", "active").order("name"),
      admin.from("erp_modules").select("module_code,module_name,module_group,route,status,sort_order").eq("status", "active").order("sort_order"),
      admin.from("organization_modules").select("organization_id,module_code,enabled"),
    ]);
    for (const result of [organizations, catalog, assignments]) if (result.error) throw result.error;

    const catalogByCode = new Map((catalog.data || []).map((module: any) => [module.module_code, module]));
    const sourceByKey = new Map(
      [...DEFAULT_MODULE_NAVIGATION.modules, ...REPOSITORY_MODULE_PAGES].map((module: any) => [`${module.module_code}::${module.route || ""}`, module]),
    );
    const modules = Array.from(sourceByKey.values()).map((module: any) => {
      const catalogModule = catalogByCode.get(module.module_code);
      const isControlPlaneModule = PLATFORM_CONTROL_PLANE_MODULES.some((item) => item.module_code === module.module_code);
      return {
        ...module,
        ...(catalogModule || {}),
        ...platformModuleReadiness(module.module_code),
        assignmentSupported: Boolean(catalogModule) || isControlPlaneModule,
      };
    });
    for (const module of catalog.data || []) {
      if (!modules.some((item: any) => item.module_code === module.module_code && item.route === module.route)) {
        modules.push({ ...module, ...platformModuleReadiness(module.module_code), assignmentSupported: true });
      }
    }

    const assignmentsByOrganization = new Map<string, Record<string, boolean>>();
    for (const row of assignments.data || []) {
      const current = assignmentsByOrganization.get(row.organization_id) || {};
      current[row.module_code] = row.enabled === true;
      assignmentsByOrganization.set(row.organization_id, current);
    }

    return NextResponse.json({
      modules,
      organizations: (organizations.data || []).map((organization: any) => ({
        ...organization,
        assignments: assignmentsByOrganization.get(organization.id) || {},
      })),
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Could not load organization module inventory." }, { status: 500 });
  }
}
