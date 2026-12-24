import type { Metadata } from "next";
import { Users } from "lucide-react";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { dateString, formatDateTime } from "@/lib/dates";
import { employeeQuery, listEmployees } from "@/modules/employees/service";
import { EmployeeDialog, LoginDialog } from "./dialogs";

export const metadata: Metadata = { title: "Employees" };

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const result = await listEmployees(actor, employeeQuery.parse(params));
  return (
    <>
      <PageHeader title="Employees" description="People who work in production, and their sign-in details."><EmployeeDialog /></PageHeader>
      <Card>
        <FilterBar
          values={params}
          filters={[
            { type: "search", name: "q", label: "Search", placeholder: "Name, code or phone" },
            { type: "select", name: "status", label: "Status", options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }] },
          ]}
        />
        {result.rows.length === 0 ? (
          <EmptyState icon={Users} title="No employees found">Add an employee and give them a username and password so that they can see their work.</EmptyState>
        ) : (
          <Table>
            <THead><tr><Th>Name</Th><Th>Phone</Th><Th>Username</Th><Th>Last sign-in</Th><Th numeric>Open orders</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
            <TBody>
              {result.rows.map((employee) => (
                <tr key={employee.id}>
                  <Td><p className="font-medium">{employee.fullName}</p><p className="text-soft">{employee.employeeCode}</p></Td>
                  <Td>{employee.phone ?? "–"}</Td>
                  <Td>{employee.user?.username ?? <span className="text-warn">No login yet</span>}</Td>
                  <Td>{employee.user?.lastLoginAt ? formatDateTime(employee.user.lastLoginAt) : "Never"}</Td>
                  <Td numeric>
                    {employee._count.assignments > 0 ? <TextLink href={`/owner/production/orders?employeeId=${employee.id}`}>{employee._count.assignments}</TextLink> : 0}
                  </Td>
                  <Td><StatusBadge status={employee.status} /></Td>
                  <Td>
                    <div className="flex justify-end gap-1.5">
                      <EmployeeDialog
                        employee={{
                          id: employee.id, employeeCode: employee.employeeCode, fullName: employee.fullName, phone: employee.phone, address: employee.address,
                          joiningDate: employee.joiningDate ? dateString(employee.joiningDate) : null, notes: employee.notes,
                        }}
                      />
                      <LoginDialog employeeId={employee.id} name={employee.fullName} username={employee.user?.username ?? null} />
                      <ConfirmAction
                        size="sm"
                        variant="ghost"
                        label={employee.status === "ACTIVE" ? "Deactivate" : "Activate"}
                        title={employee.status === "ACTIVE" ? `Deactivate ${employee.fullName}?` : `Activate ${employee.fullName}?`}
                        description={employee.status === "ACTIVE" ? "They are signed out immediately and cannot sign in again. Their production history is kept." : "They can sign in again with their username and password."}
                        path={`/api/employees/${employee.id}/status`}
                        method="PATCH"
                        body={{ status: employee.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }}
                        confirmLabel={employee.status === "ACTIVE" ? "Deactivate" : "Activate"}
                        success={employee.status === "ACTIVE" ? "Employee deactivated" : "Employee activated"}
                        danger={employee.status === "ACTIVE"}
                      />
                    </div>
                  </Td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination {...result} params={params} />
      </Card>
    </>
  );
}
