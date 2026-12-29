import PlatformHelpButton from '@/components/ui/PlatformHelpButton';
import CompanyImportModal from '@/components/ui/CompanyImportModal';
import AdminCompanyCard from '@/components/ui/AdminCompanyCard';
import AdminCompanyDialog from '@/components/ui/AdminCompanyDialog';
import CompanyHierarchyModal from '@/components/ui/CompanyHierarchyModal';
import {useAuthStore} from '@/stores/authStore';
import {COMPANY_GRID_CLASS,companyGridColumns} from '@/utils/companyGrid';
import {useNavigate} from 'react-router-dom';
import RecordAuditHistory, { AuditHistoryButton } from '@/components/ui/RecordAuditHistory';
import { companyAuthHeaders } from '@/utils/companyAuth';
import { checkCompanyDuplicates } from '@/utils/checkCompanyDuplicates';
import { useEffect, useRef, useState } from 'react';
import ListPagination from '@/components/ui/ListPagination';
import { clampPage } from '@/utils/pagination';
import { matchesSalesperson, sourceSalespeople, exactSalesRepresentative, type SalesRepresentative } from '@/utils/companySalesFilter';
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
import { Plus, Building2, ArrowDown, ArrowUp, Upload, Search, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { companySchema, type CompanyInput } from '@/utils/validationSchemas';
import type { Company, DuplicateCheckResult } from '@/types';

type SortField = 'name' | 'customer_code' | 'contact_name' | 'city' | 'contact_email' | 'contact_phone';
type SortDirection = 'asc' | 'desc';

export default function CompaniesPage() {
  const navigate=useNavigate();
  const { companies, setCompanies, updateCompany, loading, setLoading } = useCompanyStore();
  const { userProfile } = useAuthStore();
  const canManageHierarchy = userProfile?.is_active === true && ['admin','super_admin'].includes(userProfile.role);
  const [hierarchyCompany,setHierarchyCompany]=useState<Company|null>(null);
  const { confirm, alert } = useConfirm();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [importOpen,setImportOpen]=useState(false);
  const [search,setSearch]=useState('');
  const searchInput=useRef<HTMLInputElement>(null);
  const [statusFilter,setStatusFilter]=useState('all');
  const [salesFilter,setSalesFilter]=useState('all');
  const [salesReps,setSalesReps]=useState<SalesRepresentative[]>([]);
  const [salesLinkReady,setSalesLinkReady]=useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [openedCompany,setOpenedCompany]=useState<{company:Company;mode:'details'|'report'}|null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize,setPageSize]=useState<number|'fit'>('fit');
  const calcFit=()=>window.innerWidth<1024?10:Math.min(100,Math.max(3,Math.floor((window.innerHeight-200)/145))*companyGridColumns(window.innerWidth));
  const [fitSize,setFitSize]=useState(calcFit);
  const itemsPerPage=pageSize==='fit'?fitSize:pageSize;
  useEffect(()=>{const update=()=>setFitSize(calcFit());window.addEventListener('resize',update);return()=>window.removeEventListener('resize',update)},[]);
  const listTop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadCompanies();
    void loadSalesRepresentatives();
  }, []);
  async function loadSalesRepresentatives() {
    // The imported-name filter stays available without the optional linkage migration.
    const [staff, schema] = await Promise.all([
      supabase.from('users').select('id,full_name,email,is_active').eq('role','sales_representative').order('full_name'),
      supabase.from('companies').select('sales_representative_id').limit(0),
    ]);
    if (!staff.error) setSalesReps(staff.data || []);
    setSalesLinkReady(!staff.error && !schema.error);
  }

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

  const sourceOptions = sourceSalespeople(companies);
  const linkedRep = (c: Company) => salesReps.find(rep => rep.id === c.sales_representative_id);
  const matchesCompany=(c:Company)=>(statusFilter==='all'||(statusFilter==='active')===!!c.is_active)
    && matchesSalesperson(c,salesFilter)
    && [c.name,c.city,c.address,c.customer_code,c.external_ship_to,c.source_salesperson,linkedRep(c)?.full_name,c.contact_name,c.contact_email,c.contact_phone,c.branch_name].some(v=>(v||'').toLowerCase().includes(search.trim().toLowerCase()));
  const customerGroups = sortedCompanies
    .filter(company => !company.parent_company_id)
    .map(parent => ({
      parent,
      branches: sortedCompanies.filter(company => company.parent_company_id === parent.id && (salesFilter === 'all' || matchesCompany(company))),
    })).filter(group=>matchesCompany(group.parent)||group.branches.some(matchesCompany));

  // Pagination
  const activePage = clampPage(currentPage, customerGroups.length, itemsPerPage);
  const startIndex = (activePage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedCustomerGroups = customerGroups.slice(startIndex, endIndex);
  const branchCount=companies.filter(c=>c.is_branch||c.parent_company_id).length;
  const mainCompanyCount=companies.length-branchCount;
  const displayedCompanyCount = customerGroups.reduce((count, group) => count + 1 + group.branches.length, 0);
  const filteredCompanyCount = salesFilter === 'all' ? displayedCompanyCount : customerGroups.reduce((count,group)=>count+Number(matchesCompany(group.parent))+group.branches.length,0);
  const hasBranches = displayedCompanyCount !== customerGroups.length || filteredCompanyCount !== customerGroups.length;
  useEffect(() => { if (activePage !== currentPage) setCurrentPage(activePage); }, [activePage, currentPage]);
  const pagination = (position: 'top' | 'bottom') => (
    <ListPagination grouped position={position} page={activePage} pageSize={itemsPerPage} total={customerGroups.length}
      itemLabel={hasBranches ? 'company groups' : 'companies'} detail={hasBranches ? `${filteredCompanyCount} companies and locations in results` : undefined}
      onPageChange={page => { setCurrentPage(page); if (position === 'bottom') listTop.current?.scrollIntoView({ block: 'start' }); }}
      fitSize={fitSize} fitSelected={pageSize==='fit'} onFitChange={()=>{setPageSize('fit');setCurrentPage(1)}}
      onPageSizeChange={size => { setPageSize(size); setCurrentPage(1); if (position === 'bottom') listTop.current?.scrollIntoView({ block: 'start' }); }} />
  );

  // Reset to page 1 when sorting changes
  useEffect(() => {
    setCurrentPage(1);
  }, [sortField, sortDirection, search, statusFilter, salesFilter]);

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
    <div className="space-y-2.5">
      {/* One compact desktop toolbar; wrap only when the actual viewport is too narrow. */}
      <div className="flex flex-wrap items-center gap-2 xl:gap-2.5" aria-label="Company directory toolbar">
        <div className="flex items-center shrink-0 gap-3 pr-1" aria-label="Full directory metrics">
          <div className="inline-flex items-center gap-1.5 min-w-0"><h1 className="text-sm font-semibold text-gray-700 leading-none">Companies <span className="text-xl tabular-nums text-gray-900 ml-0.5">{mainCompanyCount.toLocaleString('en-US')}</span></h1><PlatformHelpButton/></div>
          <div className="text-xs text-gray-600 border-l border-gray-200 pl-3 leading-none whitespace-nowrap">Branches <span className="text-xl font-semibold tabular-nums text-gray-900 ml-0.5">{branchCount.toLocaleString('en-US')}</span></div>
        </div>
        <div className="relative flex-1 min-w-[155px] max-w-[340px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none"/>
          <input ref={searchInput} aria-label="Search companies" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search companies…" className="w-full h-9 border border-gray-300 bg-white rounded-lg pl-8 pr-8 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none"/>
          {search&&<button type="button" aria-label="Clear company search" title="Clear search" onClick={()=>{setSearch('');setCurrentPage(1);searchInput.current?.focus()}} className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-md text-gray-500 hover:bg-gray-100"><X className="w-4 h-4"/></button>}
        </div>
        <select aria-label="Company status" className="h-9 shrink-0 border border-gray-300 bg-white rounded-lg px-2 text-sm" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
          <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
        <select aria-label="Sales representative" className="h-9 w-[154px] max-w-full shrink-0 border border-gray-300 bg-white rounded-lg px-2 text-sm" value={salesFilter} onChange={e=>setSalesFilter(e.target.value)}>
          <option value="all">All sales reps</option>
          <option value="no-salesperson">No salesperson</option>
          {salesLinkReady && <option value="unlinked">Not linked to staff</option>}
          {sourceOptions.length>0&&<optgroup label="Imported salesperson">{sourceOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</optgroup>}
          {salesLinkReady&&salesReps.length>0&&<optgroup label="Linked staff representative">{salesReps.map(rep=><option key={rep.id} value={`staff:${rep.id}`}>{rep.full_name}{!rep.is_active?' (inactive)':''}</option>)}</optgroup>}
        </select>
        <div className="flex items-center gap-1 shrink-0">
          <select aria-label="Sort companies by" value={sortField} onChange={e=>{setSortField(e.target.value as SortField);setSortDirection('asc')}} className="h-9 max-w-[105px] border border-gray-300 bg-white rounded-lg px-2 text-sm"><option value="name">Name</option><option value="city">City</option><option value="contact_name">Contact</option><option value="customer_code">Company code</option></select>
          <button type="button" aria-label={sortDirection==='asc'?'Sort descending':'Sort ascending'} title={sortDirection==='asc'?'Ascending · click to reverse':'Descending · click to reverse'} onClick={()=>handleSort(sortField)} className="h-9 w-8 flex items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-600 hover:bg-gray-50">{sortDirection==='asc'?<ArrowDown className="w-4 h-4"/>:<ArrowUp className="w-4 h-4"/>}</button>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 ml-auto" aria-label="Company management actions">
          <AuditHistoryButton kind="company" toolbar />
          <button type="button" onClick={()=>setImportOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 whitespace-nowrap"><Upload className="w-4 h-4"/>Import / Review</button>
          <Button onClick={() => setIsModalOpen(true)} size="sm" className="h-9 whitespace-nowrap"><Plus className="w-4 h-4 mr-1" /> Add</Button>
        </div>
      </div>

      <div ref={listTop} className="scroll-mt-4">
      {/* Companies Table - Desktop */}
      {customerGroups.length > 0 ? (
        <Card>
          {pagination('top')}
          <div className={COMPANY_GRID_CLASS+' p-2'} aria-label="Company directory">
            {paginatedCustomerGroups.map(({parent,branches})=>
              <div key={parent.id} className="min-w-0 space-y-1">
                <AdminCompanyCard company={parent} staff={salesReps}
                  onOpen={()=>setOpenedCompany({company:parent,mode:'details'})}
                  onReport={()=>setOpenedCompany({company:parent,mode:'report'})}
                  onEdit={()=>{setEditingCompany(parent);setIsModalOpen(true)}}/>
                {branches.map(branch=><AdminCompanyCard key={branch.id} branch company={branch} staff={salesReps}
                  onOpen={()=>setOpenedCompany({company:branch,mode:'details'})}
                  onReport={()=>setOpenedCompany({company:branch,mode:'report'})}
                  onEdit={()=>{setEditingCompany(branch);setIsModalOpen(true)}}/>)}
              </div>)}
          </div>
          {pagination('bottom')}
        </Card>
      ) : (
        <Card>
          <div className="p-8 md:p-12 text-center">
            <Building2 className="w-12 h-12 mx-auto text-gray-400 mb-4" />
            <p className="text-gray-500 mb-4">{companies.length?'No matching companies (0 results)':'No companies registered'}</p>
            <Button onClick={() => setIsModalOpen(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Add First Company
            </Button>
          </div>
        </Card>
      )}

      </div>

      {openedCompany&&<AdminCompanyDialog key={openedCompany.company.id} company={openedCompany.company} staff={salesReps} mode={openedCompany.mode}
        onClose={()=>setOpenedCompany(null)}
        onReportMode={()=>setOpenedCompany({...openedCompany,mode:'report'})}
        onReport={formId=>{navigate(`/admin/create-report/report/${formId}?company=${encodeURIComponent(openedCompany.company.id)}`);setOpenedCompany(null)}}
        onEdit={()=>{setEditingCompany(openedCompany.company);setOpenedCompany(null);setIsModalOpen(true)}}
        onHierarchy={canManageHierarchy?()=>{setHierarchyCompany(openedCompany.company);setOpenedCompany(null)}:undefined}
        onDelete={()=>{const company=openedCompany.company;setOpenedCompany(null);void handleDelete(company)}}/>}
      {hierarchyCompany&&canManageHierarchy&&<CompanyHierarchyModal key={hierarchyCompany.id} company={hierarchyCompany} companies={companies}
        onClose={()=>setHierarchyCompany(null)} onSaved={update=>{
          updateCompany(update.id,{parent_company_id:update.parent_company_id??undefined,branch_name:update.branch_name??undefined,is_branch:update.is_branch});
          setHierarchyCompany(null);void loadCompanies();
        }}/>}
      <CompanyImportModal isOpen={importOpen} onClose={()=>setImportOpen(false)} onSuccess={loadCompanies}/>
      {/* Add/Edit Modal */}
      <CompanyModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingCompany(null);
        }}
        company={editingCompany}
        salesReps={salesReps}
        salesLinkReady={salesLinkReady}
        onHierarchy={canManageHierarchy?company=>{setEditingCompany(null);setIsModalOpen(false);setHierarchyCompany(company)}:undefined}
        onSuccess={loadCompanies}
      />
    </div>
  );
}

interface CompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: Company | null;
  salesReps: SalesRepresentative[];
  salesLinkReady: boolean;
  onHierarchy?: (company:Company)=>void;
  onSuccess: () => void;
}

function CompanyModal({ isOpen, onClose, company, salesReps, salesLinkReady, onSuccess, onHierarchy }: CompanyModalProps) {
  const { confirm } = useConfirm();
  const [selectedSalesRep,setSelectedSalesRep]=useState('');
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
    formState: { errors, isDirty },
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
  const exactRep = exactSalesRepresentative(watch('source_salesperson'),salesReps);
  const selectedRep = salesReps.find(rep=>rep.id===selectedSalesRep);

  // Load company data when editing
  useEffect(() => {
    if (company && isOpen) {
      setSelectedSalesRep(company.sales_representative_id||'');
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
      setSelectedSalesRep('');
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

      const changingRepresentative = salesLinkReady && selectedSalesRep !== (company?.sales_representative_id || '');
      if (changingRepresentative && !await confirm({
        title: selectedSalesRep ? 'Link sales representative?' : 'Remove sales representative link?',
        message: selectedSalesRep ? `Link this company to ${salesReps.find(rep=>rep.id===selectedSalesRep)?.full_name || 'the selected staff member'}? The imported salesperson and existing reports will be retained.` : 'Remove this link? The imported salesperson and existing reports will be retained.',
        confirmText: selectedSalesRep ? 'Link and save' : 'Remove and save', cancelText: 'Cancel',
      })) return;
      const linkFields = changingRepresentative ? {sales_representative_id:selectedSalesRep||null} : {};
      const payload = company
        ? { ...data, ...linkFields, id: company.id }
        : {
            ...data,
            ...linkFields,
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
        size="wide"
      >
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-8">
            <section className="min-w-0 space-y-3" aria-label="Company and salesperson">
              <h3 className="text-sm font-semibold text-gray-800 border-b border-gray-200 pb-2">Company &amp; Salesperson</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3">
            <div className="sm:col-span-2">
              <Input
                {...register('name')}
                label="Company Name"
                error={errors.name?.message}
                required
              />
            </div>

            {company&&onHierarchy&&<div className="sm:col-span-2 flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2">
              <span className="text-xs text-gray-600">Structure: <strong>{company.parent_company_id?'Branch':'Main company'}</strong></span>
              <Button type="button" variant="secondary" size="sm" disabled={loading} onClick={async()=>{
                if((isDirty||selectedSalesRep!==(company.sales_representative_id||''))&&!await confirm({title:'Discard unsaved edits?',message:'Save your company details first, or discard the current edits to manage its structure.',confirmText:'Discard and continue',cancelText:'Keep editing'}))return;
                onHierarchy(company);
              }}>Change structure</Button>
            </div>}
            <div className="sm:col-span-2">
              <Input
                {...register('branch_name')}
                label="Branch / Location Name"
                placeholder="Only needed when creating a branch"
                helperText="Leave blank for a main company"
                error={errors.branch_name?.message}
              />
            </div>

            <Input {...register('external_ship_to')} label="Ship To Number"/>
            <Input {...register('source_salesperson')} label="Salesperson (imported)" helperText="Original imported name."/>
            <label className="sm:col-span-2 text-sm font-medium text-gray-700">
              Linked sales representative
              {salesLinkReady ? <select aria-label="Linked sales representative" value={selectedSalesRep} onChange={e=>setSelectedSalesRep(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal">
                <option value="">Not linked</option>
                {selectedSalesRep&&!salesReps.some(rep=>rep.id===selectedSalesRep)&&<option value={selectedSalesRep} disabled>Current staff link (unavailable)</option>}
                {salesReps.filter(rep=>rep.is_active||rep.id===selectedSalesRep).map(rep=><option key={rep.id} value={rep.id} disabled={!rep.is_active}>{rep.full_name}{rep.email?` · ${rep.email}`:''}{!rep.is_active?' (inactive)':''}</option>)}
              </select> : <span className="mt-1 block text-xs font-normal text-gray-500">Staff linkage is not available yet. Imported salesperson remains searchable.</span>}
              {salesLinkReady&&<span className="mt-1 block text-xs font-normal text-gray-500">Select the confirmed staff member. Prior reports are unchanged.</span>}
            </label>
            {salesLinkReady&&exactRep&&!selectedSalesRep&&<div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary-50 px-3 py-2 text-xs">
              <span>Exact staff name: <strong>{exactRep.full_name}</strong>{exactRep.email?` · ${exactRep.email}`:''}</span>
              <Button type="button" size="sm" variant="secondary" onClick={()=>setSelectedSalesRep(exactRep.id)}>Select match</Button>
            </div>}
            {salesLinkReady&&<div className="sm:col-span-2"><Input label="Staff email" value={selectedRep?.email||''} readOnly placeholder="No linked staff email" helperText="Read-only email from linked staff."/></div>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('is_active')}/> Active company</label>
              </div>
            </section>
            <section className="min-w-0 space-y-3" aria-label="Location and contact">
              <h3 className="text-sm font-semibold text-gray-800 border-b border-gray-200 pb-2">Location &amp; Contact</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3">
            <div className="sm:col-span-2"><Input
              {...register('address')}
              label="Address"
              error={errors.address?.message}
            /></div>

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

            <div className="sm:col-span-2">
              <Textarea
                {...register('notes')}
                label="Notes"
                rows={3}
                error={errors.notes?.message}
              />
            </div>
              </div>
            </section>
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
