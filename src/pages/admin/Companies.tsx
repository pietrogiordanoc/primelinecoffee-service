import CompanyImportModal from '@/components/ui/CompanyImportModal';
import RecordAuditHistory, { AuditHistoryButton } from '@/components/ui/RecordAuditHistory';
import { companyAuthHeaders } from '@/utils/companyAuth';
import CompanyInformationBadge from '@/components/ui/CompanyInformationBadge';
import { missingCompanyInformation } from '@/utils/companyCompleteness';
import { checkCompanyDuplicates } from '@/utils/checkCompanyDuplicates';
import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useCompanyStore } from '@/stores/companyStore';
import { useConfirm } from '@/contexts/ConfirmContext';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import DuplicateWarningModal from '@/components/ui/DuplicateWarningModal';
import { Plus, Edit2, Building2, ArrowUpDown, Trash2, ChevronDown, ChevronRight, MapPin, Phone, Mail, User } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { companySchema, type CompanyInput } from '@/utils/validationSchemas';
import type { Company, DuplicateCheckResult } from '@/types';

type SortField = 'name' | 'customer_code' | 'contact_name' | 'city' | 'contact_email' | 'contact_phone';
type SortDirection = 'asc' | 'desc';

export default function CompaniesPage() {
  const { companies, setCompanies, loading, setLoading } = useCompanyStore();
  const { confirm, alert } = useConfirm();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [importOpen,setImportOpen]=useState(false);
  const [search,setSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState('all');
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [expandedCompany, setExpandedCompany] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  useEffect(() => {
    loadCompanies();
  }, []);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const sortedCompanies = [...companies].sort((a, b) => {
    const aParent = a.parent_company_id ? companies.find(company => company.id === a.parent_company_id) : a;
    const bParent = b.parent_company_id ? companies.find(company => company.id === b.parent_company_id) : b;
    const aVal = a.parent_company_id ? aParent?.name || a.branch_name || '' : a[sortField] || '';
    const bVal = b.parent_company_id ? bParent?.name || b.branch_name || '' : b[sortField] || '';
    const modifier = sortDirection === 'asc' ? 1 : -1;
    const parentResult = aVal.toString().localeCompare(bVal.toString()) * modifier;
    if (parentResult !== 0) return parentResult;
    if (a.parent_company_id && !b.parent_company_id) return 1;
    if (!a.parent_company_id && b.parent_company_id) return -1;
    return (a.branch_name || '').localeCompare(b.branch_name || '');
  });

  const matchesCompany=(c:Company)=>(statusFilter==='all'||(statusFilter==='active')===!!c.is_active) && [c.name,c.city,c.address,c.customer_code,c.external_ship_to,c.source_salesperson,c.contact_name,c.contact_email,c.contact_phone,c.branch_name].some(v=>(v||'').toLowerCase().includes(search.trim().toLowerCase()));
  const customerGroups = sortedCompanies
    .filter(company => !company.parent_company_id)
    .map(parent => ({
      parent,
      branches: sortedCompanies.filter(company => company.parent_company_id === parent.id),
    })).filter(group=>matchesCompany(group.parent)||group.branches.some(matchesCompany));

  // Pagination
  const totalPages = Math.ceil(customerGroups.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedCustomerGroups = customerGroups.slice(startIndex, endIndex);

  // Reset to page 1 when sorting changes
  useEffect(() => {
    setCurrentPage(1);
  }, [sortField, sortDirection, search, statusFilter]);

  async function loadCompanies() {
    try {
      if(!companies.length)setLoading(true);
      const all:Company[]=[];
      for(let start=0;;start+=500){
        const {data,error}=await supabase.from('companies').select('*').order('name',{ascending:true}).order('id').range(start,start+499);
        if(error)throw error;
        all.push(...(data||[]));if((data||[]).length<500)break;
      }
      setCompanies(all);
    } catch (error) {
      console.error('Error loading companies:', error);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(company: Company) {
    const confirmed = await confirm({
      title: 'Delete Company',
      message: `Are you sure you want to delete ${company.name}? This action cannot be undone.`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      danger: true,
    });

    if (!confirmed) {
      return;
    }

    try {
      const response = await fetch('/.netlify/functions/delete-company', {
        method: 'POST',
        headers: await companyAuthHeaders(),
        body: JSON.stringify({ company_id: company.id }),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Error deleting company');

      await loadCompanies();
    } catch (error) {
      console.error('Error deleting company:', error);
      await alert('Error deleting company. Please try again.', 'Error');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
        <h1 className="text-xl md:text-2xl font-bold text-gray-900">Companies</h1>
        <div className="flex flex-wrap gap-2"><AuditHistoryButton kind="company" /><Button size="sm" variant="secondary" onClick={()=>setImportOpen(true)}>Import / Review</Button></div>
        <Button onClick={() => setIsModalOpen(true)} size="sm" className="w-full sm:w-auto">
          <Plus className="w-4 h-4 mr-1" />
          Add
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2"><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search companies, Ship To, salesperson…"/><select className="border rounded-lg px-3 py-2 text-sm" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
      {/* Sort Controls & Pagination */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          onClick={() => handleSort('name')}
          className={`flex items-center gap-0.5 px-2 py-1 border rounded transition ${
            sortField === 'name'
              ? 'bg-primary-50 border-primary-500 text-primary-700'
              : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
          }`}
        >
          Name
          {sortField === 'name' && <ArrowUpDown className="w-3 h-3" />}
        </button>
        <button
          onClick={() => handleSort('city')}
          className={`flex items-center gap-0.5 px-2 py-1 border rounded transition ${
            sortField === 'city'
              ? 'bg-primary-50 border-primary-500 text-primary-700'
              : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
          }`}
        >
          City
          {sortField === 'city' && <ArrowUpDown className="w-3 h-3" />}
        </button>
        <button
          onClick={() => handleSort('contact_name')}
          className={`flex items-center gap-0.5 px-2 py-1 border rounded transition ${
            sortField === 'contact_name'
              ? 'bg-primary-50 border-primary-500 text-primary-700'
              : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
          }`}
        >
          Contact
          {sortField === 'contact_name' && <ArrowUpDown className="w-3 h-3" />}
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          <select
            value={itemsPerPage}
            onChange={(e) => {
              setItemsPerPage(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="px-1.5 py-1 border border-gray-300 rounded bg-white text-xs"
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
          <span className="text-gray-500">
            {customerGroups.reduce((count,group)=>count+1+group.branches.length,0)} shown · {sortedCompanies.length} total
          </span>
        </div>
      </div>

      {/* Companies Table - Desktop */}
      {customerGroups.length > 0 ? (
        <Card>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-3 py-2 w-[18%]">
                    <button
                      onClick={() => handleSort('name')}
                      className="flex items-center gap-1 text-xs font-medium text-gray-700 hover:text-gray-900"
                    >
                      Name
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2 w-[10%]">
                    <button
                      onClick={() => handleSort('customer_code')}
                      className="flex items-center gap-1 text-xs font-medium text-gray-700 hover:text-gray-900"
                    >
                      Code
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2 w-[10%]">
                    <button
                      onClick={() => handleSort('city')}
                      className="flex items-center gap-1 text-xs font-medium text-gray-700 hover:text-gray-900"
                    >
                      City
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2 w-[14%]">
                    <button
                      onClick={() => handleSort('contact_name')}
                      className="flex items-center gap-1 text-xs font-medium text-gray-700 hover:text-gray-900"
                    >
                      Contact
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2 w-[18%]">
                    <button
                      onClick={() => handleSort('contact_email')}
                      className="flex items-center gap-1 text-xs font-medium text-gray-700 hover:text-gray-900"
                    >
                      Email
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2 w-[12%]">
                    <button
                      onClick={() => handleSort('contact_phone')}
                      className="flex items-center gap-1 text-xs font-medium text-gray-700 hover:text-gray-900"
                    >
                      Phone
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2 w-[8%] text-xs font-medium text-gray-700">
                    Status
                  </th>
                  <th className="text-right px-3 py-2 w-[10%] text-xs font-medium text-gray-700">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {paginatedCustomerGroups.map(({ parent, branches }) => (
                  <React.Fragment key={parent.id}>
                  <tr className="hover:bg-gray-50">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded bg-indigo-100 text-indigo-600 flex items-center justify-center flex-shrink-0">
                          <Building2 className="w-3 h-3" />
                        </div>
                        <span className="text-sm font-medium text-gray-900">
                          {parent.name}
                          {parent.external_ship_to&&<span className="block text-xs font-normal text-gray-500">Ship To: {parent.external_ship_to}{parent.source_salesperson&&` · ${parent.source_salesperson}`}</span>}
                        </span>
                        <CompanyInformationBadge missing={missingCompanyInformation(parent)} />
                        {branches.length > 0 && <span className="text-[10px] text-gray-500">{branches.length} {branches.length === 1 ? 'branch' : 'branches'}</span>}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span className="text-xs font-mono font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                        {parent.customer_code}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-sm text-gray-600">
                      {parent.city || '-'}
                    </td>
                    <td className="px-3 py-2 text-sm text-gray-900">
                      {parent.contact_name || '-'}
                    </td>
                    <td className="px-3 py-2 text-sm text-gray-600">
                      <div className="truncate" title={parent.contact_email}>
                        {parent.contact_email || '-'}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-sm text-gray-600">
                      {parent.contact_phone || '-'}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 text-xs font-medium rounded-full whitespace-nowrap ${
                          parent.is_active
                            ? 'bg-green-100 text-green-700'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {parent.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setEditingCompany(parent);
                            setIsModalOpen(true);
                          }}
                          className="p-2 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          title="Edit"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(parent)}
                          className="p-2 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {branches.map(branch => (
                    <tr key={branch.id} className="bg-emerald-50/40 hover:bg-emerald-50 border-l-4 border-emerald-300">
                      <td className="px-3 py-2 pl-9">
                        <span className="text-sm text-gray-700">↳ {branch.branch_name || branch.city || 'Branch'}</span>
                        <span className="ml-2 text-[10px] font-medium text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full">Branch</span>
                        <div className="mt-1"><CompanyInformationBadge missing={missingCompanyInformation(branch)} /></div>
                      </td>
                      <td className="px-3 py-2"><span className="text-xs font-mono font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">{branch.customer_code}</span></td>
                      <td className="px-3 py-2 text-sm text-gray-600">{branch.city || '-'}</td>
                      <td className="px-3 py-2 text-sm text-gray-900">{branch.contact_name || '-'}</td>
                      <td className="px-3 py-2 text-sm text-gray-600">{branch.contact_email || '-'}</td>
                      <td className="px-3 py-2 text-sm text-gray-600">{branch.contact_phone || '-'}</td>
                      <td className="px-3 py-2"><span className={`px-2 py-0.5 text-xs font-medium rounded-full ${branch.is_active?'bg-green-100 text-green-700':'bg-red-100 text-red-700'}`}>{branch.is_active ? 'Active' : 'Inactive'}</span></td>
                      <td className="px-3 py-2"><div className="flex items-center justify-end gap-2">
                        <button onClick={() => { setEditingCompany(branch); setIsModalOpen(true); }} className="p-2 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition" title="Edit"><Edit2 className="w-4 h-4" /></button>
                        <button onClick={() => handleDelete(branch)} className="p-2 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition" title="Delete"><Trash2 className="w-4 h-4" /></button>
                      </div></td>
                    </tr>
                  ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-gray-200">
            {paginatedCustomerGroups.map(({ parent, branches }) => {
              const isExpanded = expandedCompany === parent.id;
              return (
                <div key={parent.id} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                  {/* Company Header */}
                  <div
                    className="flex items-center justify-between p-2 cursor-pointer hover:bg-gray-50"
                    onClick={() => setExpandedCompany(isExpanded ? null : parent.id)}
                  >
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <div className="w-7 h-7 rounded bg-indigo-100 text-indigo-600 flex items-center justify-center flex-shrink-0">
                        <Building2 className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-gray-900 truncate leading-none">
                          {parent.name}
                        </p>
                        <CompanyInformationBadge missing={missingCompanyInformation(parent)} />
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-xs font-mono font-semibold text-indigo-600">
                            {parent.customer_code}
                          </span>
                          {parent.city && (
                            <>
                              <span className="text-xs text-gray-300">•</span>
                              <span className="text-xs text-gray-400 truncate">{parent.city}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <span
                        className={`px-1.5 py-0.5 text-xs font-medium rounded-full whitespace-nowrap ${
                          parent.is_active
                            ? 'bg-green-100 text-green-700'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {parent.is_active ? 'Active' : 'Inactive'}
                      </span>
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                      )}
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div className="px-2 pb-2 space-y-1.5 border-t border-gray-100 bg-gray-50">
                      {/* Contact Info */}
                      {parent.contact_name && (
                        <div className="flex items-center gap-1 pt-1.5">
                          <User className="w-3 h-3 text-gray-400 flex-shrink-0" />
                          <p className="text-xs text-gray-900 truncate">{parent.contact_name}</p>
                        </div>
                      )}
                      {parent.contact_phone && (
                        <div className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-gray-400 flex-shrink-0" />
                          <a href={`tel:${parent.contact_phone}`} className="text-xs text-primary-600 hover:underline">
                            {parent.contact_phone}
                          </a>
                        </div>
                      )}
                      {parent.contact_email && (
                        <div className="flex items-center gap-1">
                          <Mail className="w-3 h-3 text-gray-400 flex-shrink-0" />
                          <a href={`mailto:${parent.contact_email}`} className="text-xs text-primary-600 hover:underline truncate">
                            {parent.contact_email}
                          </a>
                        </div>
                      )}
                      {parent.address && (
                        <div className="flex items-start gap-1">
                          <MapPin className="w-3 h-3 text-gray-400 mt-0.5 flex-shrink-0" />
                          <p className="text-xs text-gray-600">
                            {parent.address}, {parent.city}{parent.state && `, ${parent.state}`} {parent.postal_code}
                          </p>
                        </div>
                      )}

                      {/* Actions */}
                      <div className="flex items-center gap-1.5 pt-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingCompany(parent);
                            setIsModalOpen(true);
                          }}
                          className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded transition"
                        >
                          <Edit2 className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(parent);
                          }}
                          className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded transition"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="mt-3 flex items-center justify-between px-2 md:px-0">
              <button
                onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                disabled={currentPage === 1}
                className="flex items-center gap-1 px-2 py-1 text-xs border border-gray-300 rounded bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Prev
              </button>
              <span className="text-xs text-gray-600">
                Page {currentPage} of {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                disabled={currentPage === totalPages}
                className="flex items-center gap-1 px-2 py-1 text-xs border border-gray-300 rounded bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <div className="p-8 md:p-12 text-center">
            <Building2 className="w-12 h-12 mx-auto text-gray-400 mb-4" />
            <p className="text-gray-500 mb-4">{companies.length?'No matching companies':'No companies registered'}</p>
            <Button onClick={() => setIsModalOpen(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Add First Company
            </Button>
          </div>
        </Card>
      )}

      <CompanyImportModal isOpen={importOpen} onClose={()=>setImportOpen(false)} onSuccess={loadCompanies}/>
      {/* Add/Edit Modal */}
      <CompanyModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingCompany(null);
        }}
        company={editingCompany}
        onSuccess={loadCompanies}
      />
    </div>
  );
}

interface CompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: Company | null;
  onSuccess: () => void;
}

function CompanyModal({ isOpen, onClose, company, onSuccess }: CompanyModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCheckResult[]>([]);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [pendingData, setPendingData] = useState<CompanyInput | null>(null);
  const [parentCompanyId, setParentCompanyId] = useState<string | null>(null);
  const [isBranch, setIsBranch] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    setValue,
    watch,
  } = useForm<CompanyInput>({
    resolver: zodResolver(companySchema),
    defaultValues: company || {},
  });

  const watchedName = watch('name');
  const watchedCity = watch('city');
  const watchedPhone = watch('contact_phone');

  // Load company data when editing
  useEffect(() => {
    if (company && isOpen) {
      setValue('name', company.name || '');
      setValue('external_ship_to',company.external_ship_to||'');
      setValue('source_salesperson',company.source_salesperson||'');
      setValue('is_active',!!company.is_active);
      setValue('address', company.address || '');
      setValue('city', company.city || '');
      setValue('state', company.state || '');
      setValue('postal_code', company.postal_code || '');
      setValue('contact_name', company.contact_name || '');
      setValue('contact_email', company.contact_email || '');
      setValue('contact_phone', company.contact_phone || '');
      setValue('notes', company.notes || '');
      setValue('branch_name', company.branch_name || '');
      setIsBranch(false);
      setParentCompanyId(null);
    } else if (!company && isOpen) {
      reset({name:'',is_active:true,external_ship_to:'',source_salesperson:'',address:'',city:'',state:'',postal_code:'',contact_name:'',contact_email:'',contact_phone:'',notes:'',branch_name:''});
      setIsBranch(false);
      setParentCompanyId(null);
    }
  }, [company, isOpen, setValue, reset]);

  const handleFormSubmit = async (data: CompanyInput) => {
    if (loading) return;
    if (!company) {
      setLoading(true);
      setError(null);
      try {
        const matches = await checkCompanyDuplicates(data.name, data.city, data.contact_phone);
        if (matches.length > 0) {
          setDuplicates(matches);
          setPendingData(data);
          setShowDuplicateModal(true);
          return;
        }
      } catch {
        setError('Unable to check for duplicate companies. Please try again before creating a company.');
        return;
      } finally {
        setLoading(false);
      }
    }
    await saveCompany(data, false, null);
  };

  const saveCompany = async (data: CompanyInput, asBranch: boolean, parentId: string | null) => {
    try {
      setLoading(true);
      setError(null);

      const payload = company 
        ? { ...data, id: company.id }
        : {
            ...data,
            is_branch: asBranch,
            parent_company_id: parentId,
            branch_name: asBranch ? data.branch_name?.trim() || null : null,
          };

      const response = await fetch('/.netlify/functions/upsert-company', {
        method: 'POST',
        headers: await companyAuthHeaders(),
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Error saving company');
      }

      reset();
      setShowDuplicateModal(false);
      setPendingData(null);
      setDuplicates([]);
      onClose();
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Error saving company');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNew = () => {
    if (pendingData) {
      saveCompany(pendingData, false, null);
    }
  };

  const handleCreateBranch = (parentId: string) => {
    if (pendingData && !pendingData.branch_name?.trim()) {
      setError('Enter a Branch / Location Name before creating a branch.');
      setShowDuplicateModal(false);
      return;
    }
    if (pendingData) {
      saveCompany(pendingData, true, parentId);
    }
  };

  const handleUseExisting = (existingCompany: DuplicateCheckResult) => {
    setShowDuplicateModal(false);
    setPendingData(null);
    setDuplicates([]);
    onClose();
    // Could optionally navigate to the existing company or show a message
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={company ? 'Edit Company' : 'Add Company'}
        size="lg"
      >
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <Input
                {...register('name')}
                label="Company Name"
                error={errors.name?.message}
                required
              />
            </div>

            <div className="md:col-span-2">
              <Input
                {...register('branch_name')}
                label="Branch / Location Name"
                placeholder="Only needed when creating a branch"
                helperText="Leave blank for a main company"
                error={errors.branch_name?.message}
              />
            </div>

            <Input {...register('external_ship_to')} label="Ship To Number"/>
            <Input {...register('source_salesperson')} label="Source Salesperson"/>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('is_active')}/> Active company</label>
            <div />
            <Input
              {...register('address')}
              label="Address"
              error={errors.address?.message}
            />

            <Input
              {...register('city')}
              label="City"
              error={errors.city?.message}
            />

            <Input
              {...register('state')}
              label="State/Province"
              error={errors.state?.message}
            />

            <Input
              {...register('postal_code')}
              label="Postal Code"
              error={errors.postal_code?.message}
            />

            <Input
              {...register('contact_name')}
              label="Contact Name"
              error={errors.contact_name?.message}
            />

            <Input
              {...register('contact_email')}
              type="email"
              label="Contact Email"
              error={errors.contact_email?.message}
            />

            <Input
              {...register('contact_phone')}
              label="Contact Phone"
              error={errors.contact_phone?.message}
            />

            <div className="md:col-span-2">
              <Textarea
                {...register('notes')}
                label="Notes"
                error={errors.notes?.message}
              />
            </div>
          </div>

          {company && isOpen && <RecordAuditHistory kind="company" entityId={company.id} compact />}
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={loading}>
              {company ? 'Update' : 'Create'} Company
            </Button>
          </div>
        </form>
      </Modal>

      <DuplicateWarningModal
        isOpen={showDuplicateModal}
        onClose={() => {
          setShowDuplicateModal(false);
          setPendingData(null);
          setDuplicates([]);
        }}
        duplicates={duplicates}
        onCreateNew={handleCreateNew}
        onCreateBranch={handleCreateBranch}
        onUseExisting={handleUseExisting}
        customerName={pendingData?.name || ''}
      />
    </>
  );
}
