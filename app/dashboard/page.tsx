"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { uiTier } from '@/lib/tierAccess';
import { withArea, stripArea, type SearchArea } from '@/lib/searchArea';
import { buildSearchBody, freshFilters, isPilotState, type SearchState } from '@/lib/searchState';
import { NC_CREDIT } from '@/lib/ncStates';
import { TX_CREDIT } from '@/lib/txStates';
import { HI_CREDIT } from '@/lib/hiStates';
import { useAuth } from "@clerk/nextjs";
import Header from "@/components/dashboard/Header";
import FilterSidebar from "@/components/dashboard/FilterSidebar";
import ResultsList from "@/components/dashboard/ResultsList";
import MapView from "@/components/dashboard/MapView";
import UpsellModal from "@/components/dashboard/UpsellModal";
import CRMPanel from "@/components/dashboard/CRMPanel";
import SubscriptionBanner from "@/components/dashboard/SubscriptionBanner";

export default function Dashboard() {
  const { isLoaded, userId } = useAuth();
  
  const [filters, setFilters] = useState({
    counties: [], // Clean slate by default
    landUse: [],
    acreageMin: undefined,
    acreageMax: undefined,
    maxDistance: 0,
    ownerType: 'all', // 'all', 'in_state', 'out_of_state'
    parcelId: '',
    limit: 1000
  });

  // The drawn search area lives in its own state so changing/applying sidebar filters can never drop it.
  const [searchArea, setSearchArea] = useState<SearchArea | null>(null);
  // Florida is the live product; North Carolina is an admin-only pilot (the state picker only shows for admins).
  const [searchState, setSearchState] = useState<SearchState>('FL');
  // Tell the AI Analyst panel which state the map is on (it only covers Florida for now).
  useEffect(() => {
    try { sessionStorage.setItem('lo:search-state', searchState); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('landoracle:search-state', { detail: searchState }));
    return () => { try { sessionStorage.removeItem('lo:search-state'); } catch { /* ignore */ } window.dispatchEvent(new CustomEvent('landoracle:search-state', { detail: 'FL' })); };
  }, [searchState]);
  const [clearShapeSignal, setClearShapeSignal] = useState(0);
  const areaFilters = useMemo(() => withArea(filters, searchArea), [filters, searchArea]);

  const [userTier, setUserTier] = useState<'demo' | 'paid'>('demo');
  const [userRole, setUserRole] = useState<string>('user'); // Admin Role
  const [pilotStates, setPilotStates] = useState(false); // may use the Texas / North Carolina pilots (shows the state picker)
  const [pilotAllCounties, setPilotAllCounties] = useState(true); // false = a paying/granted account: NC/TX lists show only their picked counties

  const [parcels, setParcels] = useState<any[]>([]);
  const [geojson, setGeojson] = useState<any>({ type: 'FeatureCollection', features: [] });
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [popupInfo, setPopupInfo] = useState<any | null>(null);
  const [unlockedCounties, setUnlockedCounties] = useState<string[]>([]); // User's unlocked list
  const [showUpsell, setShowUpsell] = useState(false); // Shared Upsell State
  const [searchError, setSearchError] = useState<string | null>(null); // Error message
  const [searchNotice, setSearchNotice] = useState<string | null>(null); // Non-error note (e.g. daily row limit reached)
  const [aiResults, setAiResults] = useState<{ count: number } | null>(null); // parcels pushed in by the AI Analyst
  
  // Track leads being saved
  const [markingIds, setMarkingIds] = useState<string[]>([]);
  
  // Mobile UI State
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [isMobileResultsOpen, setIsMobileResultsOpen] = useState(false);

  // Loads the user's plan and unlocked counties. Runs on page load AND again whenever the counties
  // change (the "Choose your counties" popup) or the tab regains focus, so a new subscriber never
  // sees counties they just picked still locked.
  const loadUserInfo = useCallback((trackLogin: boolean) => {
    if (!userId) return;
    fetch('/api/user/counties', { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
         if (data.role) setUserRole(data.role); // Set Role
         setPilotStates(!!data.pilotStates); // admins, plus granted accounts when the pilot states are opened to them
         setPilotAllCounties(data.pilotAllCounties !== false);

         if (data.selected) setUnlockedCounties(data.selected); // Set Unlocked Counties

         setUserTier(uiTier(data.role, data.tier)); // admin or a paid plan (scout, pro, statewide, enterprise) = paid; everything else = free

         if (trackLogin) {
           // Analytics: Track Login (once per page load, not on refreshes)
           import('@/lib/analytics').then(({ trackLogin: track }) => {
               track({ userId: userId, tier: data.tier });
           });
         }
      })
      .catch(err => console.error("Failed to fetch tier", err));
  }, [userId]);

  useEffect(() => {
    loadUserInfo(true);
    const refresh = () => loadUserInfo(false);
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('counties-updated', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('counties-updated', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadUserInfo]);

  // Ref to track the current abort controller
  const abortControllerRef = useRef<AbortController | null>(null);

  // A search needs something to look at: a county, a drawn area, a parcel ID or an address. With none of those the old
  // behaviour was to pull the first 1,000 parcels of the whole state, which took about 30 seconds and showed a random scatter.
  // Clearing a drawn shape removes only the shape. It must NOT silently rerun a (possibly county-wide) search with the
  // leftover filters, so the next search waits for the user to click Apply Filters or draw again.
  const skipNextSearchRef = useRef(false);
  const [areaCleared, setAreaCleared] = useState(false);

  const hasScope = (filters.counties?.length || 0) > 0 || !!searchArea || !!String((filters as any).parcelId || '').trim() || !!String((filters as any).address || '').trim();

  const fetchData = useCallback(async () => {
    // Cancel previous request if exists
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    // The shape was just cleared: empty the shape's results and wait for the user instead of searching again.
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      setIsLoading(false);
      setSearchError(null);
      setSearchNotice(null);
      setAiResults(null);
      setParcels([]);
      setGeojson({ type: 'FeatureCollection', features: [] });
      setTotalCount(0);
      return;
    }
    setAreaCleared(false);
    setAiResults(null);   // a real search (filters or a drawn shape) replaces the AI Analyst's parcels, so drop its banner and export mode

    // Nothing to search yet: show the empty start screen and do not call the server.
    if (!hasScope) {
      setIsLoading(false);
      setSearchError(null);
      setSearchNotice(null);
      setAiResults(null);
      setParcels([]);
      setGeojson({ type: 'FeatureCollection', features: [] });
      setTotalCount(0);
      return;
    }

    // Create new controller
    const controller = new AbortController();
    abortControllerRef.current = controller;
    
    setIsLoading(true);
    setSearchError(null); // Clear previous errors
    setSearchNotice(null);
    try {
      const res = await fetch('/api/parcels/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildSearchBody(filters, searchArea, searchState)),
        signal: controller.signal
      });
      const data = await res.json();
      console.log("[Dashboard] Search Response:", data.count, "records"); // DEBUG
      
      if (data.error) {
        console.error('Search error:', data.error);
        setSearchError(data.message || data.error || 'Search failed. Please try again.');
        setParcels([]);
        setGeojson({ type: 'FeatureCollection', features: [] });
        setTotalCount(0);
        return;
      }
      
      setParcels(data.list || []);
      setGeojson(data.geojson || { type: 'FeatureCollection', features: [] });
      setTotalCount(data.count || 0);
      if (data.rowCap?.truncated) setSearchNotice(data.rowCap.message);

      // Mobile: If specific filters applied, maybe auto-close filters? 
      // User preference: let's keep it manual for now or auto-close on "Apply".
      if (window.innerWidth < 768) {
         setIsMobileFiltersOpen(false); // Auto-close drawer on search
      }

      // Analytics: Track Search
      import('@/lib/analytics').then(({ trackPropertySearch }) => {
          trackPropertySearch({
              county: filters.counties,
              acreageMin: filters.acreageMin || 0,
              acreageMax: filters.acreageMax || 0,
              resultsCount: data.count || 0
          });
      });

    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.log('[Dashboard] Fetch aborted');
      } else {
        console.error('Fetch error:', err);
      }
    } finally {
      // Only unset loading if THIS request finished (not aborted)
      if (abortControllerRef.current === controller) {
        setIsLoading(false);
        abortControllerRef.current = null;
      }
    }
  }, [filters, searchArea, searchState, hasScope]);

  // Debounce effect? Or simple effect.
  useEffect(() => {
    if (isLoaded) {
      fetchData();
    }
  }, [fetchData, isLoaded]);

  // AI Analyst -> dashboard: show the parcels it found in the normal list and map.
  const showAiParcels = useCallback(async (keys: string[], select?: string) => {
    try {
      const res = await fetch('/api/assistant/parcels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keys }) });
      const data = await res.json();
      if (data.error) { setSearchError(data.error); return; }
      abortControllerRef.current?.abort();
      setParcels(data.list || []);
      setGeojson(data.geojson || { type: 'FeatureCollection', features: [] });
      setTotalCount(data.count || 0);
      setAiResults({ count: data.count || 0 });
      if (select) {
        const hit = (data.list || []).find((p: any) => p.parcel_key === select);
        if (hit && hit.latitude && hit.longitude) setPopupInfo({ start_lat: hit.latitude, start_lng: hit.longitude, properties: hit });
      }
    } catch (err) {
      console.error('AI results error:', err);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    const take = (d: { keys?: string[]; select?: string } | null) => { if (d?.keys?.length) void showAiParcels(d.keys, d.select); };
    // Results handed over before the dashboard was open (assistant used on another page)
    try {
      const pending = sessionStorage.getItem('lo:ai-parcels');
      if (pending) { sessionStorage.removeItem('lo:ai-parcels'); take(JSON.parse(pending)); }
    } catch { /* ignore */ }
    const onShow = (e: Event) => take((e as CustomEvent).detail);
    window.addEventListener('landoracle:show-parcels', onShow);
    return () => window.removeEventListener('landoracle:show-parcels', onShow);
  }, [isLoaded, showAiParcels]);

  // Switching state starts clean: filters, drawn area, outline on the map, results and popups are all cleared.
  const handleStateChange = (next: SearchState) => {
    abortControllerRef.current?.abort();
    setSearchState(next);
    setFilters(freshFilters() as any);
    setSearchArea(null);
    setClearShapeSignal((n) => n + 1);
    setAiResults(null);
    setPopupInfo(null);
    setParcels([]);
    setGeojson({ type: 'FeatureCollection', features: [] });
    setTotalCount(0);
    setSearchError(null);
  };

  const handleExport = async (leadKeys?: string[]) => {
    // While the AI Analyst's parcels are on screen, export exactly those parcels (not the last filter search).
    const exportingLeads = Array.isArray(leadKeys);
    const exportingAi = !exportingLeads && !!aiResults;
    try {
      const res = await fetch(exportingAi || exportingLeads ? '/api/assistant/export' : '/api/parcels/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(exportingLeads ? { keys: leadKeys!.slice(0, 60) } : exportingAi ? { keys: parcels.map((p: any) => p.parcel_key).filter(Boolean).slice(0, 60) } : buildSearchBody(filters, searchArea, searchState))
      });
      
      if (!res.ok) {
        if (exportingAi || exportingLeads) {
          const j = await res.json().catch(() => ({}));
          alert(j.message || 'Failed to export data');
          return;
        }
        if (isPilotState(searchState)) { const j = await res.json().catch(() => ({})); if (j?.message) { alert(j.message); return; } } // pilot states: show the reason (Florida keeps its generic message)
        throw new Error('Export failed');
      }
      
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${exportingLeads ? 'leads' : exportingAi ? 'ai_parcels' : 'parcels'}_export_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      // Analytics
      import('@/lib/analytics').then(({ trackPropertyExport }) => {
          trackPropertyExport({
              format: 'csv',
              count: totalCount,
              userTier: userTier
          });
      });
    } catch (err) {
      console.error('Export error:', err);
      alert('Failed to export data');
    }
  };

  const handleMarkLead = async (parcelId: string) => {
    if (markingIds.includes(parcelId)) return;
    
    setMarkingIds(prev => [...prev, parcelId]);
    try {
      const res = await fetch('/api/leads/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parcel_key: parcelId })
      });
      
      if (!res.ok) throw new Error('Failed to save lead');
      
      // Update local state to reflect saved
      setParcels(prev => prev.map(p => 
        p.parcel_key === parcelId ? { ...p, is_lead: true } : p
      ));
      
      // Update map features if needed (complex re-render, maybe skip for now or update robustly)
      
    } catch (err) {
      console.error('Mark Lead Error:', err);
      alert('Failed to save lead');
    } finally {
      setMarkingIds(prev => prev.filter(id => id !== parcelId));
    }
  };
  const handleParcelSelect = (parcel: any) => {
    // Only set if coordinates exist
    if (parcel.latitude && parcel.longitude) {
      setPopupInfo({
        start_lat: parcel.latitude,
        start_lng: parcel.longitude,
        properties: parcel
      });
    } else {
        console.warn("Parcel missing coordinates", parcel);
    }
  };

  if (!isLoaded) return <div className="h-screen flex items-center justify-center">Loading...</div>;

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
      <Header />
      <SubscriptionBanner />

      {searchNotice && (
        <div className="bg-amber-600 text-white px-6 py-3 shadow-lg flex items-center justify-between" role="status">
          <span className="font-medium">{searchNotice}</span>
          <button onClick={() => setSearchNotice(null)} className="text-amber-100 hover:text-white">✕</button>
        </div>
      )}

      {/* Desktop Error Notification */}
      {searchError && (
        <div className="bg-red-600 text-white px-6 py-3 shadow-lg flex items-center justify-between">
          <span className="font-medium">{searchError}</span>
          <button 
            onClick={() => setSearchError(null)}
            className="text-red-200 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}
      
      {isPilotState(searchState) && (
        <div className="bg-blue-900 text-blue-50 px-6 py-1.5 text-xs">{searchState === 'TX' ? 'Texas' : searchState === 'HI' ? 'Hawaii' : 'North Carolina'} pilot (early access). {searchState === 'TX' ? TX_CREDIT : searchState === 'HI' ? HI_CREDIT : NC_CREDIT}</div>
      )}

      {!aiResults && hasScope && areaCleared && (
        <div className="bg-blue-100 text-blue-900 px-6 py-2 shadow text-sm">
          Shape cleared. Click Apply Filters to search with your current filters, or draw a new area.
        </div>
      )}

      {!aiResults && !hasScope && (
        <div className="bg-blue-100 text-blue-900 px-6 py-2 shadow text-sm">
          Pick a county in the Filters and click Apply Filters, or draw an area on the map, to start searching parcels.
        </div>
      )}

      {aiResults && (
        <div className="bg-emerald-700 text-white px-6 py-2 shadow flex items-center justify-between text-sm">
          <span>Showing {aiResults.count} parcel{aiResults.count === 1 ? '' : 's'} from the AI Analyst</span>
          <div className="flex items-center gap-4">
            <button onClick={() => void handleExport()} className="underline hover:text-emerald-100">Download these as CSV</button>
            <button onClick={() => { setAiResults(null); void fetchData(); }} className="underline hover:text-emerald-100">Back to my filters</button>
          </div>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden relative">
        {/* Sidebar - Mobile Drawer & Desktop Static */}
        <div className={`
            fixed inset-0 z-50 bg-black/50 transition-opacity md:hidden
            ${isMobileFiltersOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}
        `} onClick={() => setIsMobileFiltersOpen(false)} />
        
        <div className={`
            fixed inset-y-0 left-0 z-50 w-80 bg-theme-sidebar shadow-2xl transform transition-transform duration-300 ease-in-out md:relative md:transform-none md:shadow-none md:flex
            ${isMobileFiltersOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}>
          <FilterSidebar 
            initialFilters={areaFilters}
            searchState={searchState}
            onStateChange={handleStateChange}
            isAdmin={userRole === 'admin' || pilotStates}
            onFilterChange={(f: any) => setFilters(stripArea(f))}
            onClearArea={() => { setSearchArea(null); setClearShapeSignal((n) => n + 1); }}
            userTier={userTier}
            unlockedCounties={unlockedCounties}
            pilotCounties={pilotAllCounties ? undefined : unlockedCounties}
            onUpsell={() => {
                setShowUpsell(true);
            }}
          />
          {/* Mobile Close Button */}
          <button 
             onClick={() => setIsMobileFiltersOpen(false)}
             className="absolute top-4 right-4 p-2 bg-white/10 text-white rounded-full md:hidden"
          >
             ✕
          </button>
        </div>
        
        {/* Main Content */}
        <main className="flex-1 flex relative">
          {/* Map */}
          <div className="flex-1 relative z-0">
            <MapView 
              geojson={geojson} 
              popupInfo={popupInfo}
              setPopupInfo={setPopupInfo}
              isLoading={isLoading}
              userRole={userRole}
              userTier={userTier}
              onUpsell={() => setShowUpsell(true)}
              clearShapeSignal={clearShapeSignal}
              focusState={searchState}
              onSearchArea={(bounds, shape) => {
                  if (shape) setSearchArea({ shape, bounds: [bounds[0], bounds[1], bounds[2], bounds[3]] });
                  else {
                    // Clear Shape: remove the shape only, and do not search again by itself
                    if (searchArea) { skipNextSearchRef.current = true; setAreaCleared(true); }
                    setSearchArea(null);
                  }
              }}
            />
            {/* Mobile Floating Controls */}
            <div className="absolute bottom-6 left-4 right-4 flex gap-3 z-10 md:hidden pointer-events-none">
                {/* Error Notification */}
                {searchError && (
                  <div className="absolute bottom-full left-0 mb-3 w-full bg-red-600 text-white px-3 py-2 rounded-lg shadow-lg text-sm font-medium flex items-center justify-between pointer-events-auto">
                    <span>{searchError}</span>
                    <button 
                      onClick={() => setSearchError(null)}
                      className="ml-2 text-red-200 hover:text-white"
                    >
                      ✕
                    </button>
                  </div>
                )}
                <button 
                  onClick={() => setIsMobileFiltersOpen(true)}
                  className="flex-1 py-3 bg-slate-900 text-white font-bold rounded-lg shadow-lg pointer-events-auto flex items-center justify-center gap-2"
                >
                   <span>Filters</span>
                   {/* Count active filters approx */}
                   <span className="bg-blue-600 text-[10px] px-1.5 py-0.5 rounded-full">
                     {(filters.counties?.length || 0) + (filters.landUse?.length || 0)}
                   </span>
                </button>
                <button 
                  onClick={() => setIsMobileResultsOpen(true)}
                  className="flex-1 py-3 bg-white text-slate-900 font-bold rounded-lg shadow-lg pointer-events-auto border border-gray-200"
                >
                   Results ({totalCount})
                </button>
            </div>
          </div>

          
          {/* Results List or CRM Panel (Right Panel) */}
          {/* Results List or CRM Panel (Right Panel) - Mobile Drawer & Desktop Static */}
          <div className={`
              fixed inset-0 z-50 bg-black/50 transition-opacity lg:hidden
              ${isMobileResultsOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}
          `} onClick={() => setIsMobileResultsOpen(false)} />

          <div className={`
             fixed inset-y-0 right-0 z-50 w-full sm:w-96 bg-white dark:bg-gray-800 shadow-2xl transform transition-transform duration-300 ease-in-out lg:relative lg:transform-none lg:shadow-none lg:block lg:border-l lg:border-gray-200 dark:lg:border-gray-700
             ${isMobileResultsOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'}
          `}>
             {/* Mobile Header for Results */}
             <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-gray-700 lg:hidden">
                <h3 className="font-bold text-lg dark:text-white">Results ({totalCount})</h3>
                <button onClick={() => setIsMobileResultsOpen(false)} className="p-2 bg-gray-100 dark:bg-gray-700 rounded-full">✕</button>
             </div>

            {popupInfo && popupInfo.properties ? (
                <CRMPanel 
                    parcel={popupInfo.properties} 
                    onClose={() => setPopupInfo(null)}
                    userRole={userRole}
                    userTier={userTier}
                    onUpsell={() => setShowUpsell(true)}
                />
            ) : (
                <ResultsList 
                  emptyMessage={!aiResults ? (!hasScope ? 'Pick a county on the left and click Apply Filters, or draw an area on the map, to see parcels here.' : areaCleared ? 'Shape cleared. Click Apply Filters to search with your current filters, or draw a new area.' : undefined) : undefined}
                  parcels={parcels}
                  totalCount={totalCount}
                  isLoading={isLoading}
                  onExport={() => void handleExport()}
                  onExportLeads={() => void handleExport(parcels.filter((p: any) => p.is_lead && p.parcel_key).map((p: any) => p.parcel_key))}
                  onMarkLead={handleMarkLead}
                  onSelect={handleParcelSelect}
                  markingIds={markingIds}
                  userTier={userTier}
                  onUpsell={() => setShowUpsell(true)}
                />
            )}
          </div>
        </main>
      </div>

      <UpsellModal 
        isOpen={showUpsell} 
        onClose={() => setShowUpsell(false)} 
        feature="premium features"
      />
    </div>
  );
}
