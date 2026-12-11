export type CompanyListItem = {
  id: string;
};

export function removeCompanyById<T extends CompanyListItem>(companies: T[], companyId: string): T[] {
  return companies.filter((company) => company.id !== companyId);
}
