import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { validateStaffOrgReferences } from "./staff-validation";

function client(requiredCertificationIds: number[]) {
  return {
    from(table: string) {
      const builder = {
        select: () => builder,
        eq: () => builder,
        is: () => builder,
        in: () => builder,
        then(resolve: (result: { data: unknown[]; error: null }) => unknown) {
          return Promise.resolve(
            resolve({
              data:
                table === "organization_roles"
                  ? [
                      {
                        id: 1,
                        name: "Supervisor",
                        required_certification_ids: requiredCertificationIds,
                      },
                    ]
                  : [{ id: 2, name: "Christian Science Nurse II", abbr: "CSN II" }],
              error: null,
            }),
          );
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;
}

describe("validateStaffOrgReferences", () => {
  it("rejects assigning a role when the employee lacks its required certification", async () => {
    const errors = await validateStaffOrgReferences(client([2]), "org", {
      roleIds: [1],
      certificationId: null,
    });
    expect(errors.roleIds).toBe("Supervisor requires CSN II");
  });

  it("allows a role when the employee holds a selected certification", async () => {
    const errors = await validateStaffOrgReferences(client([2]), "org", {
      roleIds: [1],
      certificationId: 2,
    });
    expect(errors.roleIds).toBeUndefined();
  });
});

describe("what a person already holds (F-306)", () => {
  /** Only id 1 is active in every table; 9 was archived. */
  const activeOne = {
    from() {
      let ids: number[] = [];
      const builder = {
        select: () => builder,
        eq: () => builder,
        is: () => builder,
        in: (_column: string, wanted: number[]) => {
          ids = wanted;
          return builder;
        },
        then: (resolve: (result: unknown) => unknown) =>
          Promise.resolve(
            resolve({
              data: ids
                .filter((id) => id === 1)
                .map((id) => ({ id, name: "Active", required_certification_ids: [] })),
              error: null,
            }),
          ),
      };
      return builder;
    },
  } as unknown as SupabaseClient;
  const held = { focusAreaIds: [1, 9], roleIds: [9], departmentIds: [9], deptAdminIds: [9] };

  it("lets an edit keep an archived role, department, area and certification", async () => {
    const errors = await validateStaffOrgReferences(activeOne, "org", {
      ...held,
      roleIds: [1, 9],
      certificationId: 9,
      current: held,
      currentCertificationId: 9,
    });
    expect(errors).toEqual({});
  });

  it("refuses to add an archived one", async () => {
    const errors = await validateStaffOrgReferences(activeOne, "org", {
      ...held,
      certificationId: 9,
      current: { focusAreaIds: [1], roleIds: [1], departmentIds: [1], deptAdminIds: [1] },
      currentCertificationId: 1,
    });
    expect(Object.keys(errors).sort()).toEqual([
      "certificationId",
      "departmentIds",
      "deptAdminIds",
      "focusAreaIds",
      "roleIds",
    ]);
  });
});
