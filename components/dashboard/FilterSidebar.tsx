"use client";

import { useState, useEffect, useRef } from 'react';
import { Layers, X, Ruler, Edit2, CheckCircle2, ScanSearch, Eye, EyeOff, Lock, MapPin } from 'lucide-react';
import { NC_COUNTY_NAMES } from '@/lib/ncStates';
import { LAND_USE_CATS, HI_LAND_USE_CATS } from '@/lib/landUseCats';
import { TX_COUNTY_NAMES } from '@/lib/txStates';
import { HI_COUNTY_NAMES } from '@/lib/hiStates';
import { selectedNamesFor } from '@/lib/stateCounties';
import { STATE_NOTES, isPilotState, type SearchState } from '@/lib/searchState';
import { coverageTag, weakCounties } from '@/lib/landUseCoverage';

/**
 * FIXED FilterSidebar
 * 
 * Key Changes:
 * 1. Auto-applies filters when spatial search is triggered (via initialFilters.spatialShape)
 * 2. Preserves spatial filters when other filters change
 * 3. Shows indicator when spatial filter is active
 * 4. Properly syncs state between parent and child
 */

const FLORIDA_COUNTIES = [
  'Alachua', 'Baker', 'Bay', 'Bradford', 'Brevard', 'Broward', 'Calhoun', 
  'Charlotte', 'Citrus', 'Clay', 'Collier', 'Columbia', 'DeSoto', 'Dixie', 
  'Duval', 'Escambia', 'Flagler', 'Franklin', 'Gadsden', 'Gilchrist', 
  'Glades', 'Gulf', 'Hamilton', 'Hardee', 'Hendry', 'Hernando', 
  'Highlands', 'Hillsborough', 'Holmes', 'Indian River', 'Jackson', 
  'Jefferson', 'Lafayette', 'Lake', 'Lee', 'Leon', 'Levy', 'Liberty', 
  'Madison', 'Manatee', 'Marion', 'Martin', 'Miami-Dade', 'Monroe', 
  'Nassau', 'Okaloosa', 'Okeechobee', 'Orange', 'Osceola', 'Palm Beach', 
  'Pasco', 'Pinellas', 'Polk', 'Putnam', 'Santa Rosa', 'Sarasota', 
  'Seminole', 'Saint Johns', 'St. Lucie', 'Sumter', 'Suwannee', 'Taylor', 
  'Union', 'Volusia', 'Wakulla', 'Walton', 'Washington'
];

const LAND_USE_DATA = [
  { label: 'Residential (00-09)', options: [
    { code: '000', label: '00 - Vacant Residential' },
    { code: '001', label: '01 - Single Family' },
    { code: '002', label: '02 - Mobile Homes' },
    { code: '003', label: '03 - Multi-Family (2-9 units)' },
    { code: '004', label: '04 - Condominiums' },
    { code: '005', label: '05 - Cooperatives' },
    { code: '006', label: '06 - Retirement Homes' },
    { code: '007', label: '07 - Misc Residential' },
    { code: '008', label: '08 - Multi-Family (10+ units)' },
    { code: '009', label: '09 - Undefined Residential' }
  ]},
  { label: 'Commercial (10-39)', options: [
    { code: '010', label: '10 - Vacant Commercial' },
    { code: '011', label: '11 - Stores One Story' },
    { code: '012', label: '12 - Mixed Use Commercial' },
    { code: '013', label: '13 - Department Stores' },
    { code: '014', label: '14 - Supermarkets' },
    { code: '015', label: '15 - Regional Shopping Centers' },
    { code: '016', label: '16 - Community Shopping Centers' },
    { code: '017', label: '17 - Stores Multi-Story' },
    { code: '018', label: '18 - Parking Lots/Mobile Home Parks' },
    { code: '019', label: '19 - Wholesale/Distribution' },
    { code: '020', label: '20 - Vacant Industrial (Comm)' },
    { code: '021', label: '21 - Food/Drug Stores' },
    { code: '022', label: '22 - Restaurants/Cafeterias' },
    { code: '023', label: '23 - Drive-In Restaurants' },

    // { code: '024', label: '24 - Banks/Savings & Loans' }, // Removed per user request
    { code: '025', label: '25 - Office Buildings One Story' },
    { code: '026', label: '26 - Office Buildings Multi-Story' },
    { code: '027', label: '27 - Professional Service Buildings' },
    { code: '028', label: '28 - Airports/Marinas/Special' },
    { code: '029', label: '29 - Nightclubs/Bars' },
    { code: '030', label: '30 - Florists/Greenhouses' },
    { code: '031', label: '31 - Drive-In Theaters' },
    { code: '032', label: '32 - Enclosed Theaters/Auditoriums' },
    { code: '033', label: '33 - Drive-In/Convenience Markets' },
    { code: '034', label: '34 - Service Stations' },
    { code: '035', label: '35 - Car Washes' },
    { code: '036', label: '36 - Repair Garages' },
    { code: '037', label: '37 - Auto Sales/Marine Sales' },
    { code: '038', label: '38 - Public Storage/Warehouses' },
    { code: '039', label: '39 - Hotels/Motels' }
  ]},
  { label: 'Industrial (40-49)', options: [
    { code: '040', label: '40 - Vacant Industrial' },
    { code: '041', label: '41 - Light Manufacturing' },
    { code: '042', label: '42 - Heavy Industrial/Manufacturing' },
    { code: '043', label: '43 - Lumber Yards' },
    { code: '044', label: '44 - Packing Plants' },
    { code: '045', label: '45 - Canneries/Bottling' },
    { code: '046', label: '46 - Other Food Processing' },
    { code: '047', label: '47 - Mineral Processing' },
    { code: '048', label: '48 - Warehousing/Distribution Terminals' },
    { code: '049', label: '49 - Open Storage' }
  ]},
  { label: 'Agriculture (50-69)', options: [
    { code: '050', label: '50 - Cropland - Row Crops' },
    { code: '051', label: '51 - Timberland - Commercial Forest' },
    { code: '052', label: '52 - Pastureland - Improved' },
    { code: '053', label: '53 - Grazing Land - Native' },
    { code: '054', label: '54 - Cropland - Field Crops' },
    { code: '055', label: '55 - Cropland - Vegetable Crops' },
    { code: '056', label: '56 - Cropland - Citrus' },
    { code: '057', label: '57 - Cropland - Fruit (Non-Citrus)' },
    { code: '058', label: '58 - Cropland - Other Groves' },
    { code: '059', label: '59 - Specialty Farms' },
    { code: '060', label: '60 - Poultry Operations' },
    { code: '061', label: '61 - Dairies' },
    { code: '062', label: '62 - Livestock Feedlots' },
    { code: '063', label: '63 - Ornamentals - Misc Ag' },
    { code: '064', label: '64 - General Livestock Ranching' },
    { code: '065', label: '65 - Beef Cattle Ranching' },
    { code: '066', label: '66 - Horse Farms/Training' },
    { code: '067', label: '67 - Sod Farms' },
    { code: '068', label: '68 - Vacant Agricultural' },
    { code: '069', label: '69 - Other Agricultural' }
  ]},
  { label: 'Institutional (70-79)', options: [
    { code: '070', label: '70 - Vacant Institutional' },
    { code: '071', label: '71 - Churches' },
    { code: '072', label: '72 - Private Schools/Colleges' },
    { code: '073', label: '73 - Homes for Aged' },
    { code: '074', label: '74 - Clubs/Lodges' },
    { code: '075', label: '75 - Hospitals' },
    { code: '076', label: '76 - Mortuaries/Cemeteries' },
    { code: '077', label: '77 - Orphanages/Childcare' },
    { code: '078', label: '78 - Cultural Organizations' },
    { code: '079', label: '79 - Detention/Correctional' }
  ]},
  { label: 'Government (80-89)', options: [
    { code: '080', label: '80 - Vacant Governmental' },
    { code: '081', label: '81 - Military' },
    { code: '082', label: '82 - Forest/Parks/Recreational' },
    { code: '083', label: '83 - Public County Schools' },
    { code: '084', label: '84 - Colleges' },
    { code: '085', label: '85 - Hospitals' },
    { code: '086', label: '86 - County Government Services' },
    { code: '087', label: '87 - State Government Services' },
    { code: '088', label: '88 - Federal Government Services' },
    { code: '089', label: '89 - Municipal Government Services' }
  ]},
  { label: 'Miscellaneous (90-99)', options: [
    { code: '090', label: '90 - Leasehold Interests' },
    { code: '091', label: '91 - Utility Sites' },
    { code: '092', label: '92 - Mining Lands/Petroleum' },
    { code: '093', label: '93 - Subsurface Rights' },
    { code: '094', label: '94 - Right of Way' },
    { code: '095', label: '95 - Rivers/Lakes/Submerged' },
    { code: '096', label: '96 - Sewage Disposal' },
    { code: '097', label: '97 - Swamp/Marsh/Flood Plain' },
    { code: '098', label: '98 - Beach/Dunes/Vegetation' },
    { code: '099', label: '99 - Non-Agricultural Acreage' }
  ]}
];

interface FilterSidebarProps {
  onFilterChange: (filters: any) => void;
  initialFilters: any;
  userTier?: string;
  unlockedCounties?: string[];
  /** Picked counties (stored keys) for non-admin accounts in NC/TX; undefined = show every county of the state. */
  pilotCounties?: string[];
  onUpsell?: () => void;
  /** Called by Clear All / Reset so the page also drops the drawn area and the map clears its outline. */
  onClearArea?: () => void;
  /** Admin-only state picker (Florida is the live product; North Carolina is an admin pilot). */
  searchState?: SearchState;
  onStateChange?: (state: SearchState) => void;
  isAdmin?: boolean;
}

export default function FilterSidebar({ 
  onFilterChange, 
  initialFilters, 
  userTier = 'demo', 
  unlockedCounties = ['Baker'],
  pilotCounties,
  onUpsell,
  onClearArea,
  searchState = 'FL',
  onStateChange,
  isAdmin = false
}: FilterSidebarProps) {
  const isInitialMount = useRef(true);
  const previousSpatialShapeRef = useRef<any>(null);
  
  
  const [filters, setFilters] = useState(() => ({
    ...initialFilters,
    landUse: initialFilters.landUse || []
  }));
  
  const [localParcelId, setLocalParcelId] = useState(filters.parcelId || '');
  const [localAddress, setLocalAddress] = useState(filters.address || ''); // New Local State
  const [countySearch, setCountySearch] = useState('');
  // Florida: show only the counties this account can search; the full list (locked ones show a lock) is one click away.
  const [showAllCounties, setShowAllCounties] = useState(false);
  const [landUseSearch, setLandUseSearch] = useState('');

  // KEY FIX: Sync with parent AND auto-apply when spatial shape changes
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      previousSpatialShapeRef.current = initialFilters.spatialShape;
      return;
    }
    
    // Detect if spatial shape has changed (new polygon drawn)
    const spatialShapeChanged = JSON.stringify(initialFilters.spatialShape) !== 
                                JSON.stringify(previousSpatialShapeRef.current);
    
    if (spatialShapeChanged && initialFilters.spatialShape) {
      console.log('[FilterSidebar] Spatial shape changed, auto-applying filters');
      
      // Merge current local filters with new spatial shape and trigger search
      const mergedFilters = {
        ...filters,
        spatialShape: initialFilters.spatialShape,
        minLat: initialFilters.minLat,
        maxLat: initialFilters.maxLat,
        minLon: initialFilters.minLon,
        maxLon: initialFilters.maxLon
      };
      
      setFilters(mergedFilters);
      previousSpatialShapeRef.current = initialFilters.spatialShape;
      
      // Auto-apply the merged filters
      onFilterChange(mergedFilters);
    } else {
      // Normal sync without auto-apply
      setFilters((prev: any) => ({
        ...prev,
        ...initialFilters
      }));
    }
  }, [initialFilters]);

  const handleChange = (key: string, value: any) => {
    setFilters((prev: any) => ({ ...prev, [key]: value }));
  };

  const handleCountyToggle = (county: string) => {
    const isLocked = !isPilotState(searchState) && !unlockedCounties.includes(county);
    if (isLocked) {
      if (onUpsell) onUpsell();
      return;
    }

    const current = filters.counties || [];
    const updated = current.includes(county)
      ? current.filter((c: string) => c !== county)
      : [...current, county];
    handleChange('counties', updated);
  };

  const handleLandUseToggle = (code: string) => {
    const current = filters.landUse || [];
    const updated = current.includes(code)
      ? current.filter((c: string) => c !== code)
      : [...current, code];
    handleChange('landUse', updated);
  };

  const setAcreageRange = (min: number | undefined, max: number | undefined) => {
    setFilters((prev: any) => ({ ...prev, acreageMin: min, acreageMax: max }));
  };

  // KEY FIX: Preserve spatial filters when applying
  const handleApply = () => {
    // Include spatial filters from initialFilters if they exist
    const filtersToApply = {
      ...filters,
      spatialShape: initialFilters.spatialShape || filters.spatialShape,
      minLat: initialFilters.minLat || filters.minLat,
      maxLat: initialFilters.maxLat || filters.maxLat,
      minLon: initialFilters.minLon || filters.minLon,
      maxLon: initialFilters.maxLon || filters.maxLon
    };
    onFilterChange(filtersToApply);
  };

  // One-click seller-signals starting point; applies immediately.
  const applyOutOfStateVacantPreset = () => {
    const next = {
      ...filters,
      landUse: isPilotState(searchState) ? [] : ['000', '010', '020', '040', '068', '070', '080'],
      vacantOnly: isPilotState(searchState) ? true : undefined,
      ownerType: 'out_of_state',
      absentee: true,
      nonHomestead: isPilotState(searchState) ? undefined : true,
      noSaleYears: undefined,
      spatialShape: initialFilters.spatialShape || filters.spatialShape,
      minLat: initialFilters.minLat || filters.minLat,
      maxLat: initialFilters.maxLat || filters.maxLat,
      minLon: initialFilters.minLon || filters.minLon,
      maxLon: initialFilters.maxLon || filters.maxLon,
    };
    setFilters(next);
    onFilterChange(next);
  };

  const handleReset = () => {
    const reset = {
      counties: [],
      landUse: [],
      acreageMin: undefined,
      acreageMax: undefined,
      marketValueMin: undefined,
      marketValueMax: undefined,
      maxDistance: 0,
      ownerType: 'all',
      absentee: undefined,
      nonHomestead: undefined,
      noSaleYears: undefined,
      vacantOnly: undefined,
      limit: 1000,
      // EXPLICITLY clear spatial filters
      spatialShape: null,
      minLat: undefined,
      maxLat: undefined,
      minLon: undefined,
      maxLon: undefined,
      // Reset Address
      address: ''
    };
    setFilters(reset);
    setLocalAddress(''); // Reset local input
    onFilterChange(reset);
    onClearArea?.();
    previousSpatialShapeRef.current = null;
  };

  // Helper to remove specific item from list
  const removeItem = (key: string, value: string) => {
    const list = filters[key] || [];
    handleChange(key, list.filter((i: string) => i !== value));
  };

  const isGroupSelected = (options: { code: string }[]) => {
    return options.every(opt => (filters.landUse || []).includes(opt.code));
  };

  const toggleGroup = (options: { code: string }[]) => {
    const allSelected = isGroupSelected(options);
    const current = filters.landUse || [];
    let updated;
    
    if (allSelected) {
      const codesToRemove = options.map(o => o.code);
      updated = current.filter((c: string) => !codesToRemove.includes(c));
    } else {
      const newCodes = options.map(o => o.code).filter(c => !current.includes(c));
      updated = [...current, ...newCodes];
    }
    handleChange('landUse', updated);
  };

  const handleParcelSearch = () => {
    onFilterChange({ ...filters, parcelId: localParcelId, address: '' }); // Clear address if ID searching
  };

  const handleAddressSearch = () => {
    onFilterChange({ ...filters, address: localAddress, parcelId: '' }); // Clear ID if address searching
  };

  // Check if spatial filter is active
  const hasSpatialFilter = !!(initialFilters.spatialShape && 
    typeof initialFilters.spatialShape === 'object' && 
    Object.keys(initialFilters.spatialShape).length > 0);

  return (
    <div className="w-80 flex-shrink-0 bg-theme-sidebar border-r border-theme h-full overflow-y-auto p-4 flex flex-col gap-6 font-medium">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white mb-4 tracking-tight">FILTERS</h2>

        {/* STATE PICKER (admin only) */}
        {isAdmin && onStateChange && (
          <div className="mb-4">
            <div className="flex rounded-lg overflow-hidden border border-slate-600" role="group" aria-label="State">
              {(['FL', 'NC', 'TX', 'HI'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => { if (st !== searchState) onStateChange(st); }}
                  className={`flex-1 py-2 text-xs font-bold uppercase tracking-wide transition-colors ${searchState === st ? 'bg-blue-600 text-white' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
                >
                  {st === 'FL' ? 'Florida' : st === 'NC' ? 'N. Carolina' : st === 'TX' ? 'Texas' : 'Hawaii'}
                </button>
              ))}
            </div>
            {isPilotState(searchState) && (
              <ul className="mt-2 space-y-1">
                {STATE_NOTES[searchState].map((n) => (<li key={n} className="text-[10px] text-amber-700 dark:text-amber-300 leading-snug">{n}</li>))}
              </ul>
            )}
          </div>
        )}

        {/* SPATIAL FILTER INDICATOR */}
        {hasSpatialFilter && (
          <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-lg">
            <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300">
              <MapPin size={16} />
              <span className="text-sm font-semibold">Custom Area Active</span>
            </div>
            <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
              Results filtered to drawn polygon
            </p>
          </div>
        )}

        {/* Active Filters Summary */}
        {(
           filters.counties?.length > 0 || 
           filters.landUse?.length > 0 || 
           filters.maxDistance > 0 || 
           (filters.acreageMin !== undefined && filters.acreageMin !== 0) || 
           filters.acreageMax !== undefined ||
           filters.marketValueMin !== undefined ||
           filters.marketValueMax !== undefined ||
           filters.absentee || filters.nonHomestead || filters.noSaleYears || filters.vacantOnly
        ) && (
          <div className="mb-4 p-3 bg-blue-100 dark:bg-blue-900/40 border border-blue-200 dark:border-blue-500/30 rounded-lg">
             <div className="flex justify-between items-center mb-2">
               <span className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase tracking-tighter">Active Filters</span>
               <button onClick={handleReset} className="text-[10px] text-blue-600 dark:text-blue-300 hover:text-blue-800 dark:hover:text-white underline">Clear All</button>
             </div>
             
             {/* Counties */}
             {filters.counties?.length > 0 && (
               <div className="mb-2">
                 <span className="text-[10px] text-blue-800 dark:text-gray-400 block mb-1">Counties ({filters.counties.length})</span>
                 <div className="flex flex-wrap gap-1">
                   {filters.counties.map((c: string) => (
                     <span key={c} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-blue-600 text-white">
                       {c}
                       <button onClick={() => removeItem('counties', c)} className="ml-1 hover:text-red-200"><X size={10}/></button>
                     </span>
                   ))}
                 </div>
               </div>
             )}

             {/* Land Use */}
             {filters.landUse?.length > 0 && (
               <div>
                 <span className="text-[10px] text-blue-800 dark:text-gray-400 block mb-1">Land Use ({filters.landUse.length})</span>
                  <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto custom-scrollbar">
                   {filters.landUse.map((code: string) => (
                     <span key={code} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-emerald-700 text-white">
                       {code}
                       <button onClick={() => removeItem('landUse', code)} className="ml-1 hover:text-red-200"><X size={10}/></button>
                     </span>
                   ))}
                 </div>
               </div>
             )}

             {/* Acreage */}
             {((filters.acreageMin !== undefined && filters.acreageMin > 0) || filters.acreageMax !== undefined) && (
               <div className="mt-2">
                 <span className="text-[10px] text-blue-800 dark:text-gray-400 block mb-1">Acreage</span>
                 <div className="flex flex-wrap gap-1">
                   <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-amber-600 text-white">
                     {(filters.acreageMin || 0)} - {filters.acreageMax || 'Any'} ac
                     <button onClick={() => setAcreageRange(0, undefined)} className="ml-1 hover:text-red-200"><X size={10}/></button>
                   </span>
                 </div>
               </div>
             )}

             {/* Market Value */}
             {(filters.marketValueMin !== undefined || filters.marketValueMax !== undefined) && (
               <div className="mt-2">
                 <span className="text-[10px] text-blue-800 dark:text-gray-400 block mb-1">Market Value</span>
                 <div className="flex flex-wrap gap-1">
                   <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-cyan-600 text-white">
                    ${(filters.marketValueMin || 0).toLocaleString()} - {filters.marketValueMax ? `$${filters.marketValueMax.toLocaleString()}` : 'Any'}
                     <button onClick={() => { handleChange('marketValueMin', undefined); handleChange('marketValueMax', undefined); }} className="ml-1 hover:text-red-200"><X size={10} /></button>
                   </span>
                 </div>
               </div>
             )}

             {/* Distance to Highway */}
             {filters.maxDistance !== undefined && filters.maxDistance > 0 && (
               <div className="mt-2">
                 <span className="text-[10px] text-blue-800 dark:text-gray-400 block mb-1">Distance to Highway</span>
                 <div className="flex flex-wrap gap-1">
                   <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-purple-600 text-white">
                     &lt; {filters.maxDistance} Miles
                     <button onClick={() => handleChange('maxDistance', undefined)} className="ml-1 hover:text-red-200"><X size={10}/></button>
                   </span>
                 </div>
               </div>
             )}

             {/* Seller signals */}
             {(filters.absentee || filters.nonHomestead || filters.noSaleYears || filters.vacantOnly) && (
               <div className="mt-2">
                 <span className="text-[10px] text-blue-800 dark:text-gray-400 block mb-1">Seller Signals</span>
                 <div className="flex flex-wrap gap-1">
                   {filters.absentee && (
                     <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-emerald-600 text-white">
                       Absentee owner
                       <button onClick={() => handleChange('absentee', undefined)} className="ml-1 hover:text-red-200"><X size={10}/></button>
                     </span>
                   )}
                   {filters.nonHomestead && (
                     <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-emerald-600 text-white">
                       Not a homestead
                       <button onClick={() => handleChange('nonHomestead', undefined)} className="ml-1 hover:text-red-200"><X size={10}/></button>
                     </span>
                   )}
                   {filters.vacantOnly && (
                     <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-emerald-600 text-white">
                       Likely vacant land
                       <button onClick={() => handleChange('vacantOnly', undefined)} className="ml-1 hover:text-red-200"><X size={10}/></button>
                     </span>
                   )}
                   {filters.noSaleYears && (
                     <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-emerald-600 text-white">
                       No sale shown in {filters.noSaleYears}+ yrs
                       <button onClick={() => handleChange('noSaleYears', undefined)} className="ml-1 hover:text-red-200"><X size={10}/></button>
                     </span>
                   )}
                 </div>
               </div>
             )}
          </div>
        )}

        {/* Parcel ID Search */}
        <div className="mb-6 p-3 bg-theme-input rounded border border-theme">
          <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">
            Find by Parcel ID
          </label>
          <div className="flex flex-col gap-2">
            <input 
              type="text"
              placeholder="Enter ID (e.g. 011N...)"
              className="w-full px-3 py-2 text-sm border border-theme rounded-md bg-white text-black font-bold placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={localParcelId}
              onChange={(e) => setLocalParcelId(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleParcelSearch()}
            />
            <button 
              onClick={handleParcelSearch}
              className="w-full py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded shadow-sm transition-colors"
            >
              Search Record
            </button>
          </div>
        </div>

        {/* Address Search */}
        <div className="mb-6 p-3 bg-theme-input rounded border border-theme">
          <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">
            Find by Address
          </label>
          <div className="flex flex-col gap-2">
            <input 
              type="text"
              placeholder="Enter Address (e.g. 123 Main)"
              className="w-full px-3 py-2 text-sm border border-theme rounded-md bg-white text-black font-bold placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={localAddress}
              onChange={(e) => setLocalAddress(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddressSearch()}
            />
            <button 
              onClick={handleAddressSearch}
              className="w-full py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded shadow-sm transition-colors"
            >
              Search Address
            </button>
          </div>
        </div>
        
        {/* Counties */}
        <div className="mb-6">
          <div className="flex justify-between items-center mb-2">
            <label className="block text-base font-bold text-slate-900 dark:text-white uppercase tracking-wide">
              Counties <span className="text-xs font-normal text-slate-500 dark:text-slate-300 ml-1">({(filters.counties || []).length})</span>
            </label>
            <button
              onClick={() => { handleChange('counties', []); setCountySearch(''); }}
              className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase tracking-wider rounded transition-colors"
            >
              Reset
            </button>
          </div>
          
          {/* County Search */}
          <div className="mb-2">
             <input 
                type="text"
                placeholder="Type to filter..."
                value={countySearch}
                onChange={(e) => setCountySearch(e.target.value)}
                className="w-full px-2 py-1 text-xs bg-white border border-gray-300 rounded text-black font-bold placeholder:text-gray-500 focus:border-blue-500 focus:outline-none"
             />
          </div>

          {pilotCounties && isPilotState(searchState) && (
            <div className="mb-2 text-xs text-slate-600 dark:text-slate-300">
              {selectedNamesFor(pilotCounties, searchState as 'NC' | 'TX').length === 0 ? 'You have not picked any counties here yet. ' : 'Showing the counties you picked. '}
              <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('landoracle:open-county-picker', { detail: { state: searchState } }))} className="font-bold text-blue-600 underline">Change counties</button>
            </div>
          )}
          <div className="max-h-40 overflow-y-auto border border-theme rounded p-2 bg-theme-input shadow-sm">
            {(searchState === 'NC' ? NC_COUNTY_NAMES : searchState === 'TX' ? TX_COUNTY_NAMES : searchState === 'HI' ? HI_COUNTY_NAMES : FLORIDA_COUNTIES)
              .filter(c => !(pilotCounties && isPilotState(searchState)) || selectedNamesFor(pilotCounties, searchState as 'NC' | 'TX').includes(c))
              .filter(c => isPilotState(searchState) || showAllCounties || c === 'Baker' || unlockedCounties.includes(c))
              .filter(c => c.toLowerCase().includes(countySearch.toLowerCase()))
              .map(county => {
              const isLocked = !isPilotState(searchState) && county !== 'Baker' && !unlockedCounties.includes(county);
              const isChecked = (filters.counties || []).includes(county);

              if (isLocked) {
                return (
                  <div 
                    key={county}
                    className="flex items-center justify-between p-1 rounded cursor-pointer transition-colors opacity-60 hover:bg-gray-100"
                    onClick={() => onUpsell?.()}
                  >
                    <div className="flex items-center space-x-2">
                      <div className="w-4 h-4 rounded border border-gray-400 bg-gray-100 flex items-center justify-center">
                        <Lock size={10} className="text-gray-400" />
                      </div>
                      <span className="text-sm text-gray-500">{county}</span>
                    </div>
                    <Lock size={12} className="text-gray-400" />
                  </div>
                );
              }

              return (
                <label 
                  key={county} 
                  className="flex items-center justify-between p-1 rounded cursor-pointer transition-colors hover:bg-theme-sidebar"
                >
                  <div className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleCountyToggle(county)}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-slate-800 dark:text-gray-100 font-medium">{county}</span>
                  </div>
                  {isPilotState(searchState) && (() => {
                    const cov = coverageTag(searchState as 'NC' | 'TX', county);
                    return cov ? <span title={cov.long} className={`text-[10px] whitespace-nowrap ${cov.level === 'good' ? 'text-emerald-600 dark:text-emerald-400' : cov.level === 'limited' ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400'}`}>{cov.short}</span> : null;
                  })()}
                </label>
              );
            })}
          </div>
          {!isPilotState(searchState) && FLORIDA_COUNTIES.length > Math.max(unlockedCounties.length, 1) && (
            <button
              type="button"
              onClick={() => setShowAllCounties(v => !v)}
              className="mt-1 text-xs text-blue-400 hover:text-blue-300 underline"
            >
              {showAllCounties ? 'Show only my counties' : `Show all ${FLORIDA_COUNTIES.length} counties`}
            </button>
          )}
        </div>

        {isPilotState(searchState) && (
          <div className="mb-6">
            <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">Vacant Land</label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={!!filters.vacantOnly} onChange={(e) => handleChange('vacantOnly', e.target.checked ? true : undefined)} className="mt-0.5 w-4 h-4" />
              <span className="text-sm text-slate-900 dark:text-white">
                Likely vacant land
                <span className="block text-[10px] text-gray-400">Estimated: land value but no building value or year built. {searchState === 'TX' ? 'Texas class C (vacant lot) where the county supplies one, otherwise land value with no building value. Travis has no class codes.' : searchState === 'HI' ? 'Hawaii: land value but no building value, not conservation land. There is no use code in the free data.' : 'NC land-use codes are missing for about half of parcels.'}</span>
              </span>
            </label>
          </div>
        )}

        {isPilotState(searchState) && (
          <div className="mb-6">
            <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">
              Land Use <span className="text-xs font-normal text-slate-500 dark:text-slate-300 ml-1">({(filters.useCats || []).length})</span>
            </label>
            <div className="space-y-1">
              {(searchState === 'HI' ? HI_LAND_USE_CATS : LAND_USE_CATS).map((c) => (
                <label key={c.key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(filters.useCats || []).includes(c.key)}
                    onChange={(e) => {
                      const cur: string[] = filters.useCats || [];
                      handleChange('useCats', e.target.checked ? [...cur, c.key] : cur.filter((k) => k !== c.key));
                      // "Likely vacant land" and a built category (single-family, condo...) can never match the same parcel: picking one drops the vacant-only filter
                      if (e.target.checked && c.key !== 'vacant' && filters.vacantOnly) handleChange('vacantOnly', undefined);
                    }}
                    className="w-4 h-4"
                  />
                  <span className="text-sm text-slate-900 dark:text-white">{c.label}</span>
                </label>
              ))}
            </div>
            <p className="text-[10px] text-gray-400 mt-1">{searchState === 'HI'
              ? 'From the county tax class (Maui, Oahu). "Single-family" is an estimate: residential class, a building, no condo units. Oahu has no apartment class, so Oahu apartments are not separated.'
              : searchState === 'TX'
              ? 'From the Texas property class. Parcels with no class only match "Vacant land" when they look vacant.'
              : 'Sorted from each county’s own wording for the use, so a few parcels may land in the wrong group. Parcels with no use recorded only match "Vacant land" when they look vacant.'}</p>
            {(() => {
              const weak = weakCounties(searchState as 'NC' | 'TX', filters.counties || []);
              if (!weak.length) return null;
              return (
                <div className="mt-2 rounded border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 p-2">
                  <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Land use is incomplete in {weak.length === 1 ? 'this county' : 'some of your counties'}</p>
                  <ul className="mt-1 space-y-0.5">
                    {weak.slice(0, 5).map((w) => (
                      <li key={w.name} className="text-[10px] text-amber-800 dark:text-amber-200 leading-snug">{w.name}: {w.tag.pct === 0 ? 'no land-use data yet' : `${w.tag.pct}% of parcels classed`}</li>
                    ))}
                    {weak.length > 5 && <li className="text-[10px] text-amber-800 dark:text-amber-200">and {weak.length - 5} more</li>}
                  </ul>
                  <p className="mt-1 text-[10px] text-amber-800 dark:text-amber-200 leading-snug">A land-use filter leaves out parcels with no class, so results there are a partial list. Owner, address, acreage and value search still cover every parcel.</p>
                </div>
              );
            })()}
          </div>
        )}

        {/* Land Use (Florida DOR codes) */}
        <div className={isPilotState(searchState) ? 'hidden' : 'mb-6'}>
          <div className="flex justify-between items-center mb-2">
            <label className="block text-base font-bold text-slate-900 dark:text-white uppercase tracking-wide">
              Land Use <span className="text-xs font-normal text-slate-500 dark:text-slate-300 ml-1">({(filters.landUse || []).length})</span>
            </label>
            <div className="flex space-x-2">
              <button 
                onClick={() => {
                  // ONLY Vacant Land codes - excludes occupied properties like 001 (Single Family)
                  // 000=Vacant Residential, 010=Vacant Commercial, 020=Vacant Industrial (Comm)
                  // 040=Vacant Industrial, 068=Vacant Agricultural, 070=Vacant Institutional, 080=Vacant Governmental
                  const vacantCodes = ['000', '010', '020', '040', '068', '070', '080'];
                  handleChange('landUse', vacantCodes);
                }}
                className="px-2 py-1 bg-green-600 hover:bg-green-500 text-white text-xs font-bold uppercase tracking-wider rounded transition-colors"
                title="Select all truly Vacant Land types (no occupied properties)"
              >
                Vacant Land
              </button>
              <button 
                onClick={() => { handleChange('landUse', []); setLandUseSearch(''); }}
                className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold uppercase tracking-wider rounded transition-colors"
              >
                Reset
              </button>
            </div>
          </div>

           {/* Land Use Search */}
           <div className="mb-2">
             <input 
                type="text"
                placeholder="Search codes..."
                value={landUseSearch}
                onChange={(e) => setLandUseSearch(e.target.value)}
                className="w-full px-2 py-1 text-xs bg-white border border-gray-300 rounded text-black font-bold placeholder:text-gray-500 focus:border-blue-500 focus:outline-none"
             />
          </div>

          <div className="h-64 overflow-y-auto border border-theme rounded p-2 bg-theme-input">
            {LAND_USE_DATA.map((group) => {
               // Filter options in this group
               const filteredOptions = group.options.filter(opt => 
                  opt.label.toLowerCase().includes(landUseSearch.toLowerCase()) || 
                  opt.code.includes(landUseSearch)
               );
               
               // If no options match and search is active, hide group
               if (filteredOptions.length === 0 && landUseSearch) return null;

               return (
                <div key={group.label} className="mb-3">
                  <div className="flex items-center justify-between sticky top-0 bg-theme-input z-10 py-1 border-b border-theme/50 mb-1">
                    <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wide">{group.label}</span>
                    <button 
                      onClick={() => toggleGroup(group.options)} // Toggle original group options? Or only filtered? Let's toggle original for consistency or filtered? Original is safer logic.
                      className="text-[10px] text-blue-400 hover:underline px-2"
                    >
                      {isGroupSelected(group.options) ? 'None' : 'All'}
                    </button>
                  </div>
                  <div className="pl-1 space-y-0.5">
                    {filteredOptions.map(lu => (
                    <label key={lu.code} className="flex items-center space-x-2 p-1 hover:bg-theme-sidebar rounded cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(filters.landUse || []).includes(lu.code)}
                        onChange={() => handleLandUseToggle(lu.code)}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-xs text-slate-800 dark:text-gray-100 font-medium truncate" title={lu.label}>
                        {lu.label}
                      </span>
                    </label>
                  ))}
                </div>
                  </div>
               );
            })}
          </div>
        </div>

        {/* Acreage */}
        <div className="mb-6">
          <label className="block text-base font-bold text-slate-900 dark:text-white uppercase tracking-wide mb-2">Acreage</label>
          
          {/* Presets */}
          <div className="grid grid-cols-2 gap-2 mb-3">
              {[
                { label: 'Small (3-9)', min: 3, max: 9 },
                { label: 'Med (10-20)', min: 10, max: 20 },
                { label: 'Large (20-40)', min: 20, max: 40 },
                { label: 'XL (40+)', min: 40, max: 99999 }
              ].map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => (filters.acreageMin === preset.min && filters.acreageMax === preset.max
                    ? setAcreageRange(undefined, undefined) // click the active size again to turn it off
                    : setAcreageRange(preset.min, preset.max))}
                  className={`py-2 px-1 text-xs border rounded transition-colors ${
                    filters.acreageMin === preset.min && filters.acreageMax === preset.max
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-theme-input border-theme text-theme-primary hover:border-blue-400'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
          </div>

          {/* Custom Input */}
          <div className="flex items-center space-x-2">
            <span className="text-xs font-medium text-slate-400 w-12">Custom:</span>
            <input
              type="number"
              value={filters.acreageMin || ''}
              onChange={(e) => { const v = parseFloat(e.target.value); handleChange('acreageMin', Number.isFinite(v) ? v : undefined); }}
              className="w-full px-3 py-2 border border-theme rounded-md bg-white text-black font-bold placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              placeholder="Min"
            />
            <span className="text-slate-900 dark:text-white font-bold">-</span>
            <input
              type="number"
              value={filters.acreageMax || ''}
              onChange={(e) => { const v = parseFloat(e.target.value); handleChange('acreageMax', Number.isFinite(v) ? v : undefined); }}
              className="w-full px-3 py-2 border border-theme rounded-md bg-white text-black font-bold placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              placeholder="Max"
            />
          </div>
          {(filters.acreageMin !== undefined || filters.acreageMax !== undefined) && (
            <button type="button" onClick={() => setAcreageRange(undefined, undefined)} className="mt-2 text-xs text-blue-500 hover:underline">Clear acreage (any size)</button>
          )}
        </div>

        {/* Market Value */}
        <div className="mb-6">
          <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">Market Value ($)</label>
          <div className="flex items-center space-x-2">
            <input
              type="number"
              value={filters.marketValueMin || ''}
              onChange={(e) => handleChange('marketValueMin', e.target.value ? parseFloat(e.target.value) : undefined)}
              className="w-full px-3 py-2 border border-theme rounded-md bg-white text-black font-bold placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              placeholder="Min $"
            />
            <span className="text-slate-900 dark:text-white font-bold">-</span>
            <input
              type="number"
              value={filters.marketValueMax || ''}
              onChange={(e) => handleChange('marketValueMax', e.target.value ? parseFloat(e.target.value) : undefined)}
              className="w-full px-3 py-2 border border-theme rounded-md bg-white text-black font-bold placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              placeholder="Max $"
            />
          </div>
        </div>

        {/* Owner Type */}
        <div className="mb-6">
          <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">Owner Type</label>
          <div className="flex border border-theme rounded-md overflow-hidden">
            {[
              { id: 'all', label: 'All' },
              { id: 'in_state', label: 'In State' },
              { id: 'out_of_state', label: 'Out of State' }
            ].map((type) => (
              <button
                key={type.id}
                onClick={() => handleChange('ownerType', type.id)}
                className={`flex-1 py-2 text-xs font-medium transition-colors ${
                  filters.ownerType === type.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-theme-input text-theme-primary hover:bg-theme-sidebar'
                } ${type.id !== 'out_of_state' ? 'border-r border-theme' : ''}`}
              >
                {type.label}
              </button>
            ))}
          </div>
        </div>

        {/* Seller Signals */}
        <div className="mb-6">
          <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">Seller Signals</label>
          <p className="text-[10px] text-gray-400 mb-2">Clues from public records, not proof an owner wants to sell.</p>
          <button
            type="button"
            onClick={applyOutOfStateVacantPreset}
            className="w-full mb-3 py-2 text-xs font-semibold rounded-md bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
          >
            Preset: absentee out-of-state vacant land
          </button>
          <label className="flex items-start gap-2 mb-2 cursor-pointer">
            <input type="checkbox" checked={!!filters.absentee} onChange={(e) => handleChange('absentee', e.target.checked ? true : undefined)} className="mt-0.5 w-4 h-4" />
            <span className="text-sm text-slate-900 dark:text-white">
              Absentee owner
              <span className="block text-[10px] text-gray-400">Mailing address is out of state, in a different zip code, or a different house number than the property.</span>
            </span>
          </label>
          <label className={`flex items-start gap-2 mb-2 cursor-pointer ${isPilotState(searchState) ? 'hidden' : ''}`}>
            <input type="checkbox" checked={!!filters.nonHomestead} onChange={(e) => handleChange('nonHomestead', e.target.checked ? true : undefined)} className="mt-0.5 w-4 h-4" />
            <span className="text-sm text-slate-900 dark:text-white">
              Not a homestead
              <span className="block text-[10px] text-gray-400">No homestead exemption on the 2026 roll, so it is probably not the owner&apos;s home.</span>
            </span>
          </label>
          <div className={`flex items-center gap-2 ${searchState === 'TX' || searchState === 'HI' ? 'hidden' : ''}`}>
            <span className="text-sm text-slate-900 dark:text-white">No sale shown in</span>
            <select
              value={filters.noSaleYears || ''}
              onChange={(e) => handleChange('noSaleYears', e.target.value ? parseInt(e.target.value, 10) : undefined)}
              className="px-2 py-1 border border-theme rounded-md bg-white text-black font-bold text-sm"
            >
              <option value="">Any</option>
              <option value="3">3+ years</option>
              <option value="5">5+ years</option>
              <option value="10">10+ years</option>
            </select>
          </div>
          <p className={`text-[10px] text-gray-400 mt-1 ${searchState === 'TX' || searchState === 'HI' ? 'hidden' : ''}`}>Sales data covers only a recent window, so &quot;no sale shown&quot; does not always mean a long-time owner.</p>
        </div>

        {/* Distance from Highway (Florida only) */}
        <div className={isPilotState(searchState) ? 'hidden' : 'mb-6'}>
          <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">
             Distance to Highway
          </label>
          <div className="flex items-center gap-2">
             <input
               type="number"
               min="0"
               step="0.1"
               value={filters.maxDistance || ''}
               onChange={(e) => handleChange('maxDistance', e.target.value ? parseFloat(e.target.value) : undefined)}
               placeholder="Miles (e.g. 5)"
               className="flex-1 px-3 py-2 border border-theme rounded-md bg-white text-black font-bold placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
             />
             <span className="text-sm font-bold text-slate-900 dark:text-white">Miles</span>
          </div>
          <p className="text-[10px] text-gray-400 mt-1">Leave empty for no limit.</p>
        </div>


        {/* View Limit */}
        <div className="mb-6">
          <label className="block text-base font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wide">Map View Limit</label>
          <select 
            value={filters.limit}
            onChange={(e) => handleChange('limit', parseInt(e.target.value))}
            className="w-full px-3 py-2 border border-theme rounded-md bg-theme-input text-theme-primary text-sm"
          >
            <option value={100}>100 records</option>
            <option value={500}>500 records</option>
            <option value={1000}>1,000 records</option>
            <option value={2000}>2,000 records</option>
            <option value={5000}>5,000 records</option>
          </select>
        </div>
      </div>

      <div className="mt-auto space-y-3 pt-4 border-t border-theme sticky bottom-0 -mx-4 -mb-4 px-4 pb-4 bg-theme-sidebar z-10">
        <button
          onClick={handleApply}
          className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-md shadow-sm transition-colors"
        >
          Apply Filters
        </button>
        <button
          onClick={handleReset}
          className="w-full py-2 px-4 bg-theme-input border border-theme text-theme-primary font-medium rounded-md hover:bg-theme-sidebar transition-colors"
        >
          Reset Filters
        </button>
      </div>
    </div>
  );
}
