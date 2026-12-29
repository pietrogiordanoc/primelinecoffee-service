import PlatformHelpButton from '@/components/ui/PlatformHelpButton';
import CompanyServiceHistory from '@/components/ui/CompanyServiceHistory';
import CompanySalespersonField from '@/components/ui/CompanySalespersonField';
import ServiceFormChoices from '@/components/ui/ServiceFormChoices';
import { COMPANY_GRID_CLASS, fitCompanyPageSize } from '@/utils/companyGrid';
import { clampPage, pageCount } from '@/utils/pagination';
import type { ActiveSalespersonName } from '@/utils/companySalesFilter';
import { staffAuthHeaders } from '@/lib/staffAuth';
import { companyAuthHeaders } from '@/utils/companyAuth';
import { checkCompanyDuplicates } from '@/utils/checkCompanyDuplicates';
import { useEffect, useMemo, useRef, useState } from 'react';
import { collectCompanyDirectory, DIRECTORY_FIELDS, groupCompanyDirectory, type DirectoryCompany } from '@/utils/companyDirectory';
import { companyMobileDetails } from '@/utils/mobileListContext';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useConfirm } from '@/contexts/ConfirmContext';
import Card from '@/components/ui/Card';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import DuplicateWarningModal from '@/components/ui/DuplicateWarningModal';
import { ChevronRight, Plus, ChevronDown, Search, MapPin, Phone, Mail, User, Calendar, ArrowUpDown, ChevronLeft, ChevronRight as ChevronRightIcon } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { companySchema, type CompanyInput } from '@/utils/validationSchemas';
import type { DynamicForm, Company, DuplicateCheckResult } from '@/types';

export default function TechnicianHome() {
  const navigate = useNavigate();
  const { userProfile } = useAuthStore();
  const { alert } = useConfirm();
  const [forms, setForms] = useState<DynamicForm[]>([]);
  const [companies, setCompanies] = useState<DirectoryCompany[]>([]);
  const [directoryError, setDirectoryError] = useState(false);
  const [formsLoading, setFormsLoading] = useState(true);
  const [formsError, setFormsError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [visits, setVisits] = useState<Record<string,{status:'loading'|'ready'|'error'; date?:string|null}>>({});
  const visitRequests = useRef(new Map<string,AbortController>());
  const [loading, setLoading] = useState(true);
  const [selectedCompany, setSelectedCompany] = useState<DirectoryCompany | null>(null);
  const [activeSalespeople, setActiveSalespeople] = useState<ActiveSalespersonName[]>([]);
  const [expandedCompany, setExpandedCompany] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddCompanyModalOpen, setIsAddCompanyModalOpen] = useState(false);
  const [isServiceTypeModalOpen, setIsServiceTypeModalOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [fitSize, setFitSize] = useState(() => typeof window !== 'undefined'
    ? fitCompanyPageSize(window.innerWidth, window.innerHeight) : 10);
  const [pageSizeMode, setPageSizeMode] = useState<'fit' | number>('fit');
  const itemsPerPage = pageSizeMode === 'fit' ? fitSize : pageSizeMode;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        setFitSize(fitCompanyPageSize(window.innerWidth, window.innerHeight));
        frame = 0;
      });
    };
    update();
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setDirectoryError(false);
    setFormsLoading(true); setFormsError(false);
    setCompanies([]); setForms([]);
    if (!userProfile?.id) { setLoading(false); setFormsLoading(false); return; }

    // Directory and form catalog load independently. A slow forms request
    // cannot block the list, and a failed directory is not "no companies".
    void (async () => {
      try {
        const directory = await collectCompanyDirectory(async (afterId, limit, count) => {
          let request = supabase.from('companies')
            .select(DIRECTORY_FIELDS, count ? { count:'exact' } : undefined)
            .eq('is_active', true).order('id').range(0,limit-1);
          if(afterId) request=request.gt('id',afterId);
          const {data,error,count:total}=await request.abortSignal(controller.signal);
          if(error) throw error;
          return {rows:data||[],count:total};
        });
        if(!controller.signal.aborted) setCompanies(directory);
      } catch {
        if(!controller.signal.aborted) setDirectoryError(true);
      } finally {
        if(!controller.signal.aborted) setLoading(false);
      }
    })();
    void (async () => {
      try {
        const {data,error}=await supabase.from('dynamic_forms')
          .select('id,name,category,is_active').eq('is_active',true).order('name')
          .abortSignal(controller.signal);
        if(error) throw error;
        if(!controller.signal.aborted) setForms(data as DynamicForm[] || []);
      } catch {
        if(!controller.signal.aborted) setFormsError(true);
      } finally {
        if(!controller.signal.aborted) setFormsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [userProfile?.id,revision]);

  useEffect(() => {
    setVisits({});
    setSelectedCompany(null); setExpandedCompany(null); setIsServiceTypeModalOpen(false);
    const requests=visitRequests.current;
    return () => {
      for(const controller of requests.values()) controller.abort();
      requests.clear();
    };
  },[userProfile?.id]);

  // A visit is fetched only for a company the user opens, and cached for this
  // signed-in session. No per-company requests during initial directory load.
  const openedCompanyId = isServiceTypeModalOpen ? selectedCompany?.id : expandedCompany;
  useEffect(() => {
    if(!openedCompanyId || !userProfile?.id || visits[openedCompanyId] || visitRequests.current.has(openedCompanyId)) return;
    const id=openedCompanyId;
    const controller=new AbortController();
    visitRequests.current.set(id,controller);
    setVisits(previous=>({...previous,[id]:{status:'loading'}}));
    void (async()=>{
      try {
        const {data,error}=await supabase.from('service_reports').select('created_at')
          .eq('company_id',id).order('created_at',{ascending:false}).limit(1).abortSignal(controller.signal).maybeSingle();
        if(error) throw error;
        if(!controller.signal.aborted) setVisits(previous=>({...previous,[id]:{status:'ready',date:data?.created_at||null}}));
      } catch {
        if(!controller.signal.aborted) setVisits(previous=>({...previous,[id]:{status:'error'}}));
      } finally {
        if(visitRequests.current.get(id)===controller)visitRequests.current.delete(id);
      }
    })();
  },[openedCompanyId,userProfile?.id,visits]);

  // One read-only names request (not a query for every company). RLS already
  // permits technicians to see active sales representatives. Imported names
  // remain available if the staff directory is temporarily inaccessible.
  useEffect(() => {
    let cancelled = false;
    setActiveSalespeople([]);
    if (userProfile?.id) {
      void (async () => {
        try {
          const { data, error } = await supabase.from('users')
            .select('id, full_name, is_active')
            .eq('role', 'sales_representative').eq('is_active', true);
          if (!cancelled && !error) setActiveSalespeople(data || []);
        } catch { /* The display falls back to the imported salesperson name. */ }
      })();
    }
    return () => { cancelled = true; };
  }, [userProfile?.id]);

  function handleStartReport(formId: string) {
    if (!selectedCompany) {
      alert('Please select a company first.', 'Attention');
      return;
    }
    navigate(`report/${formId}?company=${selectedCompany.id}`);
  }

  // Search and group the complete compact directory, not just the visible page.
  const customerGroups = useMemo(() => groupCompanyDirectory(companies, searchQuery, sortOrder), [companies, searchQuery, sortOrder]);
  const filteredCount = customerGroups.reduce((count, group) => count + 1 + group.branches.length, 0);

  // Pagination
  const totalPages = pageCount(customerGroups.length, itemsPerPage);
  const activePage = clampPage(currentPage, customerGroups.length, itemsPerPage);
  const startIndex = (activePage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedCustomerGroups = customerGroups.slice(startIndex, endIndex);
  useEffect(() => {
    if (activePage !== currentPage) setCurrentPage(activePage);
  }, [activePage, currentPage]);

  // Reset to page 1 when search/filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, sortOrder]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 gap-2 text-sm text-gray-600">
        <LoadingSpinner size="lg" /> Loading companies…
      </div>
    );
  }
  if (directoryError) {
    return <Card><div role="alert" className="p-6 text-center space-y-3">
      <p className="text-sm text-gray-700">Could not load the complete company directory. Please try again.</p>
      <Button onClick={()=>setRevision(value=>value+1)} size="sm">Retry</Button>
    </div></Card>;
  }

  return (
    <div className="pb-6">
      {/* Search Bar - FIXED below header */}
      <div className="fixed top-[52px] left-0 right-0 lg:left-64 z-20 bg-white border-b border-gray-200 shadow-sm px-3 py-2">
        <div className="max-w-full md:max-w-[80%] md:mx-auto space-y-1.5">
          {/* Search Input */}
          <div className="relative">
            <Search className="absolute left-0 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
            <input
              type="text"
              placeholder="Search company, address, city or phone…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-6 pr-2.5 py-1.5 border border-gray-300 rounded-md focus:ring-2 focus:ring-primary-500 focus:border-transparent text-xs bg-white"
            />
          </div>
          {/* Filters Row */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
              className="flex items-center gap-1 px-2 py-1 text-xs border border-gray-300 rounded bg-white hover:bg-gray-50"
            >
              <ArrowUpDown className="w-3 h-3" />
              {sortOrder === 'asc' ? 'A-Z' : 'Z-A'}
            </button>
            <select
              aria-label="Companies per page"
              value={pageSizeMode}
              onChange={(e) => {
                setPageSizeMode(e.target.value === 'fit' ? 'fit' : Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2 py-1 text-xs border border-gray-300 rounded bg-white"
            >
              <option value="fit">Fit screen ({fitSize})</option>
              <option value={10}>10</option>
              <option value={24}>24</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="text-xs text-gray-500">
              {filteredCount} total
            </span>
          </div>
        </div>
      </div>

      {/* Content - Padding for fixed search */}
      <div className="pt-[100px]">{/* Increased padding for larger search area */}
        {/* Select Company */}
        <div className="mt-1">
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1.5"><h2 className="text-xs font-bold text-gray-700 uppercase tracking-wide">Companies</h2><PlatformHelpButton/></div>
          <Button
            onClick={() => setIsAddCompanyModalOpen(true)}
            variant="secondary"
            size="sm"
          >
            <Plus className="w-4 h-4 mr-1" />
            New
          </Button>
        </div>
        {customerGroups.length === 0 ? (
          <Card>
            <div className="p-8 text-center">
              <p className="text-sm text-gray-500 mb-3">
                {searchQuery ? 'No companies found' : 'No companies available'}
              </p>
              {!searchQuery && (
                <Button onClick={() => setIsAddCompanyModalOpen(true)} size="sm">
                  <Plus className="w-4 h-4 mr-1" />
                  Add Company
                </Button>
              )}
            </div>
          </Card>
        ) : (
          <>
            <div className={COMPANY_GRID_CLASS} aria-label="Companies">
              {paginatedCustomerGroups.map(({ parent, branches }) => {
              const company = parent;
              const isExpanded = expandedCompany === company.id;
              const isSelected = selectedCompany?.id === company.id;
              const visit = visits[company.id];
              const lastVisit = visit?.date;
              const mobileDetails = companyMobileDetails(company);
              
              return (
                <div
                  key={company.id}
                  className={`min-w-0 bg-white rounded border transition-colors ${
                    isSelected
                      ? 'border-primary-500 shadow-sm'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  {/* Company Header - Always Visible */}
                  <div className="flex items-center gap-1 px-2">
                    <button
                      type="button"
                      aria-label={`Select ${company.name} to create a service report`}
                      aria-haspopup="dialog"
                      className="flex items-center justify-between gap-1 flex-1 min-w-0 py-2 text-left rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"
                      onClick={() => {
                        setSelectedCompany(company);
                        setIsServiceTypeModalOpen(true);
                        setExpandedCompany(null);
                      }}
                    >
                    <span className="flex items-center gap-1.5 flex-1 min-w-0">
                      {isSelected && (
                        <span className="w-3.5 h-3.5 rounded-full bg-primary-500 flex items-center justify-center flex-shrink-0">
                          <svg className="w-2 h-2 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                          </svg>
                        </span>
                      )}
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs font-semibold text-gray-900 truncate leading-none">
                          {company.parent_company_id ? `↳ ${company.branch_name || company.city || 'Branch'}` : company.name}
                        </span>
                        <span className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-xs font-mono font-semibold text-indigo-600">
                            {company.customer_code}
                          </span>
                          {(company.city || lastVisit) && (
                            <>
                              <span className="text-xs text-gray-300">•</span>
                              <span className="text-xs text-gray-400 truncate">
                                {company.city || (lastVisit && new Date(lastVisit).toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                }))}
                              </span>
                            </>
                          )}
                          {company.parent_company_id && (
                            <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">Branch</span>
                          )}
                        </span>
                        {mobileDetails && <span className="block md:hidden mt-1 text-[11px] leading-tight text-gray-600 break-words">{mobileDetails}</span>}
                      </span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" aria-hidden="true" />
                    </button>
                      {/* Separate button to expand details, accessible by keyboard. */}
                      <button
                        type="button"
                        title={isExpanded ? 'Hide company details' : 'Show company details'}
                        aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${company.name}`}
                        aria-expanded={isExpanded}
                        aria-controls={`company-details-${company.id}`}
                        onClick={() => setExpandedCompany(isExpanded ? null : company.id)}
                        className="shrink-0 p-1 hover:bg-gray-100 rounded transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-gray-300" />
                        )}
                      </button>
                  </div>

                  {/* Company Details - Expandable */}
                  {isExpanded && (
                    <div id={`company-details-${company.id}`} className="px-2 pb-1.5 space-y-1 border-t border-gray-100">
                      {company.address && (
                        <div className="flex items-start gap-1 pt-1.5">
                          <MapPin className="w-3 h-3 text-gray-400 mt-0.5 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-gray-900 leading-tight">{company.address}</p>
                            <p className="text-xs text-gray-500 leading-tight">
                              {company.city}{company.state && `, ${company.state}`} {company.postal_code}
                            </p>
                          </div>
                        </div>
                      )}
                      {company.contact_name && (
                        <div className="flex items-center gap-1">
                          <User className="w-3 h-3 text-gray-400 flex-shrink-0" />
                          <p className="text-xs text-gray-900 leading-tight">{company.contact_name}</p>
                        </div>
                      )}
                      {company.contact_phone && (
                        <div className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-gray-400 flex-shrink-0" />
                          <a href={`tel:${company.contact_phone}`} className="text-xs text-primary-600 hover:underline leading-tight">
                            {company.contact_phone}
                          </a>
                        </div>
                      )}
                      {company.contact_email && (
                        <div className="flex items-center gap-1">
                          <Mail className="w-3 h-3 text-gray-400 flex-shrink-0" />
                          <a href={`mailto:${company.contact_email}`} className="text-xs text-primary-600 hover:underline truncate leading-tight">
                            {company.contact_email}
                          </a>
                        </div>
                      )}
                      <CompanySalespersonField company={company} staff={activeSalespeople} compact />
                      <div className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-gray-400 flex-shrink-0" />
                        <p className="text-xs text-gray-500 leading-tight">
                          {visit?.status === 'error' ? 'Last visit unavailable' : !visit || visit.status === 'loading' ? 'Loading last visit…' : lastVisit
                            ? `Last visit: ${new Date(lastVisit).toLocaleDateString('en-US', {dateStyle:'long'})} at ${new Date(lastVisit).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})}`
                            : 'No recorded visits'}
                        </p>
                      </div>
                    </div>
                  )}

                  {branches.length > 0 && (
                    <div className="border-t border-emerald-100 bg-emerald-50/40 px-2 py-1.5 space-y-1">
                      {branches.map(branch => (
                        <button
                          key={branch.id}
                          type="button"
                          aria-label={`Select ${company.name} — ${branch.branch_name || branch.name || branch.city || 'Branch'} to create a service report`}
                          aria-haspopup="dialog"
                          onClick={() => {
                            setSelectedCompany(branch);
                            setIsServiceTypeModalOpen(true);
                            setExpandedCompany(null);
                          }}
                          className={`w-full min-w-0 flex items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 ${selectedCompany?.id===branch.id?'bg-emerald-100':''}`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs text-gray-700 truncate">↳ {branch.branch_name || branch.city || 'Branch'}</span>
                            {companyMobileDetails(branch,true) && <span className="block md:hidden mt-1 text-[11px] leading-tight text-gray-600 break-words">{companyMobileDetails(branch,true)}</span>}
                          </span>
                          <span className="flex items-center gap-1 flex-shrink-0">
                            <span className="text-[10px] font-medium text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full">Branch</span>
                            <span className="text-[10px] font-mono text-emerald-700">{branch.customer_code}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="mt-2 flex items-center justify-between">
              <button
                onClick={() => setCurrentPage(Math.max(1, activePage - 1))}
                disabled={activePage === 1}
                aria-label="Previous page"
                className="flex items-center gap-1 px-2 py-1 text-xs border border-gray-300 rounded bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3 h-3" />
                Prev
              </button>
              <span className="text-xs text-gray-600">
                Page {activePage} of {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage(Math.min(totalPages, activePage + 1))}
                disabled={activePage === totalPages}
                aria-label="Next page"
                className="flex items-center gap-1 px-2 py-1 text-xs border border-gray-300 rounded bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
                <ChevronRightIcon className="w-3 h-3" />
              </button>
            </div>
          )}
          </>
        )}
      </div>
      </div> {/* End pt-[100px] wrapper */}

      {/* Service Type Modal: bottom sheet on phones, centered dialog on desktop. */}
      {isServiceTypeModalOpen && selectedCompany && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black bg-opacity-50 z-40"
            onClick={() => setIsServiceTypeModalOpen(false)}
          />
          
          {/* Responsive service selection dialog */}
          <div role="dialog" aria-modal="true" aria-label="Select service type" className="fixed bottom-0 left-0 right-0 z-50 bg-white rounded-t-3xl shadow-xl max-h-[75vh] overflow-y-auto animate-slide-up md:bottom-auto md:top-1/2 md:left-1/2 md:right-auto md:w-[min(90vw,720px)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:max-h-[85vh] md:animate-none">
            {/* Handle bar */}
            <div className="flex justify-center py-3 border-b border-gray-200 md:hidden">
              <div className="w-12 h-1.5 bg-gray-300 rounded-full"></div>
            </div>

            {/* Selected Company Info */}
            <div className="px-4 py-2.5 md:px-6 md:py-4 border-b border-gray-200 bg-gray-50">
              <p className="text-xs text-gray-500 uppercase tracking-wide font-medium">Service for:</p>
              <p className="text-sm font-bold text-gray-900 mt-0.5">{selectedCompany.name}{selectedCompany.branch_name ? ` · ${selectedCompany.branch_name}` : ''}</p>
              <CompanySalespersonField company={selectedCompany} staff={activeSalespeople} compact />
              {visits[selectedCompany.id]?.status === 'ready' && visits[selectedCompany.id]?.date && <p className="text-xs text-gray-600 mt-1">Last visit: {new Date(visits[selectedCompany.id].date!).toLocaleDateString('en-US')}</p>}
              {selectedCompany.address && (
                <div className="flex items-start gap-1 mt-1">
                  <MapPin className="w-3 h-3 text-gray-400 mt-0.5 flex-shrink-0" />
                  <p className="text-xs text-gray-600">{selectedCompany.address}, {selectedCompany.city}</p>
                </div>
              )}
            </div>

            <CompanyServiceHistory key={selectedCompany.id} companyId={selectedCompany.id} />

            {/* Service Types List */}
            <div className="p-3 max-w-2xl mx-auto">
              <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">
                Select Service Type
              </h3>
              {formsLoading ? <p className="p-6 text-center text-sm text-gray-500">Loading service types…</p> : formsError ? (
                <div role="alert" className="p-4 text-center text-sm text-gray-600 space-y-2">
                  <p>Could not load service types. Please try again.</p>
                  <Button size="sm" onClick={()=>setRevision(value=>value+1)}>Retry</Button>
                </div>
              ) : forms.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-500">
                  No service types available
                </div>
              ) : (
                <ServiceFormChoices forms={forms} onSelect={formId => {
                  handleStartReport(formId);
                  setIsServiceTypeModalOpen(false);
                }} />
              )}

              {/* Cancel Button */}
              <button
                onClick={() => setIsServiceTypeModalOpen(false)}
                className="w-full mt-3 py-2 text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </>
      )}

      {/* Add Company Modal */}
      <AddCompanyModal
        isOpen={isAddCompanyModalOpen}
        onClose={() => setIsAddCompanyModalOpen(false)}
        onSuccess={(newCompany) => {
          setCompanies(previous=>[...previous,newCompany]);
          setSelectedCompany(newCompany);
          setIsAddCompanyModalOpen(false);
        }}
      />
    </div>
  );
}

interface AddCompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (company: Company) => void;
}

function AddCompanyModal({ isOpen, onClose, onSuccess }: AddCompanyModalProps) {
  const { userProfile } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCheckResult[]>([]);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [pendingData, setPendingData] = useState<any>(null);
  
  const { register, handleSubmit, formState: { errors }, reset, watch } = useForm<CompanyInput>({
    resolver: zodResolver(companySchema),
    defaultValues: { is_active: true },
  });

  const watchedName = watch('name');
  const watchedCity = watch('city');
  const watchedPhone = watch('contact_phone');

  const handleFormSubmit = async (data: CompanyInput) => {
    if (loading) return;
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
    await saveCompany(data, false, null);
  };

  const saveCompany = async (data: any, asBranch: boolean, parentId: string | null) => {
    try {
      setLoading(true);
      setError(null);

      // Use Netlify function to create company
      const response = await fetch('/.netlify/functions/upsert-company', {
        method: 'POST',
        headers: await companyAuthHeaders(),
        body: JSON.stringify({
          name: data.name,
          address: data.address || null,
          city: data.city || null,
          state: data.state || null,
          postal_code: data.postal_code || null,
          contact_name: data.contact_name || null,
          contact_email: data.contact_email || null,
          contact_phone: data.contact_phone || null,
          notes: data.notes || null,
          is_branch: asBranch,
          parent_company_id: parentId,
          branch_name: asBranch ? data.branch_name?.trim() || null : null,
        }),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Error creating company');

      // Fetch the created company
      const { data: newCompanyData, error: fetchError } = await supabase
        .from('companies')
        .select('*')
        .eq('id', result.id)
        .single();

      if (fetchError) throw fetchError;

      // Notify administrators after the customer has been saved.
      try {
        await fetch('/.netlify/functions/notify-company-created', {
          method: 'POST',
          headers: await staffAuthHeaders(),
          body: JSON.stringify({ companyId: result.id, creatorEmail: userProfile?.email || null }),
        });
      } catch (notificationError) {
        console.warn('Customer created, but administrator notification failed:', notificationError);
      }

      setShowDuplicateModal(false);
      setPendingData(null);
      setDuplicates([]);
      onSuccess(newCompanyData);
      reset();
    } catch (err: any) {
      setError(err.message || 'Error creating company');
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
  };

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title="New Company" size="md">
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-3">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg text-sm">
              {error}
            </div>
          )}

          <Input
            {...register('name')}
            label="Company Name"
            placeholder="Ex: Cafe Central"
            error={errors.name?.message}
            required
          />

          <Input
            {...register('branch_name')}
            label="Branch / Location Name"
            placeholder="Only needed when creating a branch"
            helperText="Leave blank for a main company"
          />

          <Input
            {...register('address')}
            label="Address"
            placeholder="Street and number"
            error={errors.address?.message}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              {...register('city')}
              label="City"
              placeholder="City"
              error={errors.city?.message}
            />
            <Input
              {...register('state')}
              label="State/Province"
              placeholder="State"
              error={errors.state?.message}
            />
          </div>

          <Input
            {...register('postal_code')}
            label="Postal Code"
            placeholder="00000"
            error={errors.postal_code?.message}
          />

          <Input
            {...register('contact_name')}
            label="Contact Name"
            placeholder="Name"
            error={errors.contact_name?.message}
          />

          <Input
            {...register('contact_email')}
            type="email"
            label="Contact Email"
            placeholder="contact@company.com"
            error={errors.contact_email?.message}
          />

          <Input
            {...register('contact_phone')}
            label="Contact Phone"
            placeholder="555-1234"
            error={errors.contact_phone?.message}
          />

          <Textarea
            {...register('notes')}
            label="Notes"
            placeholder="Additional company information"
            error={errors.notes?.message}
          />

          <div className="flex justify-end gap-2 pt-3">
            <Button type="button" variant="secondary" onClick={onClose} size="sm">
              Cancel
            </Button>
            <Button type="submit" loading={loading} size="sm">
              Create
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
