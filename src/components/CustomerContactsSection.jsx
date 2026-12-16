import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CONTACT_TEAMS,
  RENEWALS_OTHER_TEAM,
  CONTACT_FIELD_LIMITS,
  validateAndNormalizeContact
} from '../../shared/contactsConfig.js';
import { makeOperatorKey } from '../utils/operatorKey.js';
import {
  fetchOperatorContacts,
  createOperatorContact,
  updateOperatorContact,
  deleteOperatorContact,
  fetchRenewalsContacts
} from '../services/contactsStore.js';

const BUSINESS_UNITS = CONTACT_TEAMS;

function createEmptyContactsByBU() {
  const empty = {};
  for (const bu of BUSINESS_UNITS) {
    empty[bu] = [];
  }
  return empty;
}

// Legacy mock demo signatures excluded from one-time localStorage import
const LEGACY_MOCK_IDS = new Set([
  'bsnl-r1', 'bsnl-s1', 'bsnl-ns1', 'bsnl-ci1',
  'stc-r1', 'stc-s1', 'stc-ns1', 'stc-ci1'
]);

function isLegacyMockContact(contact) {
  if (!contact || typeof contact !== 'object') return false;
  return Boolean(contact.id && LEGACY_MOCK_IDS.has(String(contact.id)));
}

/* Removed localStorage demo seeding (commented out per migration to shared DB):
// Initial mock contacts for key operators to provide instant realistic demonstration
const INITIAL_MOCK_CONTACTS = {
  'BSNL': {
    'Roaming': [
      { id: 'bsnl-r1', name: 'Rajesh Sharma', position: 'GM - Roaming & International Business', email: 'rajesh.sharma@bsnl.co.in', mobile: '+91 94123 45678', decisionAuthority: 'Yes' }
    ],
    'Signaling': [
      { id: 'bsnl-s1', name: 'Anil Kumar', position: 'DGM - Signaling & Network Infrastructure', email: 'anil.kumar@bsnl.co.in', mobile: '+91 94987 65432', decisionAuthority: 'No' }
    ],
    'Network Security': [
      { id: 'bsnl-ns1', name: 'Priya Sundaram', position: 'Chief Security Officer', email: 'priya.sundaram@bsnl.co.in', mobile: '+91 94321 09876', decisionAuthority: 'Yes' }
    ],
    'Customer Intelligence': [
      { id: 'bsnl-ci1', name: 'Sanjay Patel', position: 'AGM - Data Analytics & Insights', email: 'sanjay.patel@bsnl.co.in', mobile: '+91 94567 89012', decisionAuthority: 'No' }
    ]
  },
  'STC': {
    'Roaming': [
      { id: 'stc-r1', name: 'Tariq Al-Mansoor', position: 'VP - Roaming & Wholesale', email: 'tariq.mansoor@stc.com.sa', mobile: '+966 50 123 4567', decisionAuthority: 'Yes' }
    ],
    'Signaling': [
      { id: 'stc-s1', name: 'Fahad Al-Harbi', position: 'Director - Core Network & Signaling', email: 'fahad.harbi@stc.com.sa', mobile: '+966 55 987 6543', decisionAuthority: 'Yes' }
    ],
    'Network Security': [
      { id: 'stc-ns1', name: 'Sara Al-Otaibi', position: 'Cybersecurity Operations Lead', email: 'sara.otaibi@stc.com.sa', mobile: '+966 54 321 0987', decisionAuthority: 'No' }
    ],
    'Customer Intelligence': [
      { id: 'stc-ci1', name: 'Khalid Al-Zahrani', position: 'Head of Customer Analytics', email: 'khalid.zahrani@stc.com.sa', mobile: '+966 56 456 7890', decisionAuthority: 'Yes' }
    ]
  }
};
*/

export default function CustomerContactsSection({ selectedOperator, selectedCountry, accountData }) {
  // Determine operator identifier key for shared DB storage and legacy migration
  const opName = selectedOperator || (accountData && accountData.name) || (typeof selectedCountry === 'string' ? selectedCountry : 'Default_Operator');
  const countryName = typeof selectedCountry === 'string'
    ? selectedCountry
    : (selectedCountry?.country || accountData?.country || 'Unknown');
  const operatorKey = useMemo(() => makeOperatorKey(countryName, opName), [countryName, opName]);
  const legacyStorageKey = `customer_contacts_${opName.replace(/\s+/g, '_')}`;
  const importedFlagKey = `customer_contacts_imported_${operatorKey}`;

  /* Removed direct localStorage state loader/saver (commented out per migration to shared API):
  // Helper to load initial contacts state
  const loadContacts = () => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Failed to load contacts from localStorage:', e);
    }

    // Check if we have pre-defined mock contacts for this operator name (e.g. STC, BSNL)
    const matchedKey = Object.keys(INITIAL_MOCK_CONTACTS).find(k => opName.toLowerCase().includes(k.toLowerCase()));
    if (matchedKey) {
      return INITIAL_MOCK_CONTACTS[matchedKey];
    }

    // Default structure with empty arrays for all 4 business units
    return {
      'Roaming': [],
      'Signaling': [],
      'Network Security': [],
      'Customer Intelligence': []
    };
  };
  */

  const [contactsByBU, setContactsByBU] = useState(createEmptyContactsByBU);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [editingContactId, setEditingContactId] = useState(null);
  const [draftContact, setDraftContact] = useState(null);
  const [addingToBU, setAddingToBU] = useState(null);
  const [formError, setFormError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [legacyContactsToImport, setLegacyContactsToImport] = useState([]);
  const [renewalsEnabled, setRenewalsEnabled] = useState(false);
  const [renewalsUnavailable, setRenewalsUnavailable] = useState(false);
  const [renewalsByTeam, setRenewalsByTeam] = useState({});

  const readLegacyImportCandidates = useCallback(() => {
    try {
      if (localStorage.getItem(importedFlagKey) === 'true') {
        return [];
      }
      const raw = localStorage.getItem(legacyStorageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return [];
      const list = [];
      for (const bu of BUSINESS_UNITS) {
        const items = Array.isArray(parsed[bu]) ? parsed[bu] : [];
        for (const item of items) {
          if (!item || isLegacyMockContact(item)) continue;
          list.push({ ...item, team: bu });
        }
      }
      return list;
    } catch {
      return [];
    }
  }, [importedFlagKey, legacyStorageKey]);

  const loadContactsFromApi = useCallback(async (signalObj) => {
    setIsLoading(true);
    setLoadError('');
    try {
      const result = await fetchOperatorContacts(operatorKey);
      if (signalObj && signalObj.cancelled) return;
      setContactsByBU(result.byTeam || createEmptyContactsByBU());
    } catch (err) {
      if (signalObj && signalObj.cancelled) return;
      setContactsByBU(createEmptyContactsByBU());
      setLoadError(err.message || 'Failed to load customer contacts.');
    } finally {
      if (!signalObj || !signalObj.cancelled) {
        setIsLoading(false);
      }
    }
  }, [operatorKey]);

  const loadRenewalsFromApi = useCallback(async (signalObj) => {
    try {
      const res = await fetchRenewalsContacts(operatorKey, opName);
      if (signalObj && signalObj.cancelled) return;
      setRenewalsEnabled(Boolean(res.enabled));
      setRenewalsUnavailable(Boolean(res.unavailable));
      setRenewalsByTeam(res.byTeam || {});
    } catch {
      if (signalObj && signalObj.cancelled) return;
      setRenewalsEnabled(true);
      setRenewalsUnavailable(true);
      setRenewalsByTeam({});
    }
  }, [operatorKey, opName]);

  // Reload contacts from API when operator selection changes
  useEffect(() => {
    const signalObj = { cancelled: false };
    setEditingContactId(null);
    setDraftContact(null);
    setAddingToBU(null);
    setFormError('');
    setEmailError('');
    setActionError('');
    setSaveSuccessMsg('');
    setRenewalsEnabled(false);
    setRenewalsUnavailable(false);
    setRenewalsByTeam({});
    setLegacyContactsToImport(readLegacyImportCandidates());
    loadContactsFromApi(signalObj);
    loadRenewalsFromApi(signalObj);
    return () => {
      signalObj.cancelled = true;
    };
  }, [operatorKey, loadContactsFromApi, loadRenewalsFromApi, readLegacyImportCandidates]);

  const flashSuccess = (message) => {
    setSaveSuccessMsg(message);
    setTimeout(() => {
      setSaveSuccessMsg(prev => (prev === message ? '' : prev));
    }, 3500);
  };

  /* Removed direct localStorage writer (commented out per migration to shared API):
  const isValidEmail = (email) => {
    if (!email) return false;
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email.trim());
  };

  const saveToLocalStorage = (updatedData) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(updatedData));
      setSaveSuccessMsg('Contacts saved successfully!');
      setTimeout(() => setSaveSuccessMsg(''), 3000);
    } catch (e) {
      console.error('Error saving contacts:', e);
    }
  };
  */

  const handleStartAdd = (bu) => {
    if (isLoading || isSaving) return;
    setAddingToBU(bu);
    setEditingContactId(null);
    setDraftContact({
      id: null,
      name: '',
      position: '',
      email: '',
      mobile: '',
      decisionAuthority: 'No'
    });
    setFormError('');
    setEmailError('');
    setActionError('');
  };

  const handleStartEdit = (bu, contact) => {
    if (isLoading || isSaving) return;
    setAddingToBU(null);
    setEditingContactId(contact.id);
    setDraftContact({
      ...contact,
      position: contact.position || '',
      mobile: contact.mobile || '',
      decisionAuthority: contact.decisionAuthority ?? ''
    });
    setFormError('');
    setEmailError('');
    setActionError('');
  };

  const handleCancelDraft = () => {
    setAddingToBU(null);
    setEditingContactId(null);
    setDraftContact(null);
    setFormError('');
    setEmailError('');
  };

  const handleSaveContact = async (bu) => {
    if (!draftContact || isSaving) return;

    const validation = validateAndNormalizeContact({
      ...draftContact,
      team: bu
    });
    if (!validation.valid) {
      if (validation.field === 'email') {
        setEmailError(validation.error);
        setFormError('');
      } else {
        setEmailError('');
        setFormError(validation.error);
      }
      return;
    }

    setEmailError('');
    setFormError('');
    setActionError('');
    setIsSaving(true);

    try {
      if (addingToBU === bu) {
        const created = await createOperatorContact(operatorKey, validation.data);
        setContactsByBU(prev => ({
          ...prev,
          [bu]: [...(prev[bu] || []), created]
        }));
        flashSuccess('Contact saved successfully!');
      } else {
        const updated = await updateOperatorContact(operatorKey, draftContact.id, validation.data);
        setContactsByBU(prev => ({
          ...prev,
          [bu]: (prev[bu] || []).map(item => (item.id === updated.id ? updated : item))
        }));
        flashSuccess('Contact updated successfully!');
      }
      handleCancelDraft();
    } catch (err) {
      if (err.status === 409 || err.field === 'email') {
        setEmailError(err.message || 'A contact with this email already exists in this team.');
      } else {
        setFormError(err.message || 'Failed to save contact.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteContact = async (bu, contactId) => {
    if (isLoading || isSaving) return;
    if (!window.confirm('Are you sure you want to remove this contact?')) return;

    setIsSaving(true);
    setActionError('');
    try {
      await deleteOperatorContact(operatorKey, contactId);
      setContactsByBU(prev => ({
        ...prev,
        [bu]: (prev[bu] || []).filter(c => c.id !== contactId)
      }));
      if (editingContactId === contactId) {
        handleCancelDraft();
      }
      flashSuccess('Contact removed.');
    } catch (err) {
      setActionError(err.message || 'Failed to remove contact.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleImportLegacyContacts = async () => {
    if (isImporting || legacyContactsToImport.length === 0) return;
    setIsImporting(true);
    setActionError('');

    const existingKeys = new Set();
    for (const bu of BUSINESS_UNITS) {
      for (const c of contactsByBU[bu] || []) {
        if (c.email) {
          existingKeys.add(`${bu}::${String(c.email).trim().toLowerCase()}`);
        }
      }
    }

    let importedCount = 0;
    let skippedCount = 0;
    let fatalError = '';

    for (const item of legacyContactsToImport) {
      if (isLegacyMockContact(item)) {
        skippedCount += 1;
        continue;
      }

      const validation = validateAndNormalizeContact({
        ...item,
        team: item.team
      });
      if (!validation.valid) {
        skippedCount += 1;
        continue;
      }

      const dedupeKey = `${validation.data.team}::${validation.data.email.toLowerCase()}`;
      if (existingKeys.has(dedupeKey)) {
        skippedCount += 1;
        continue;
      }

      try {
        await createOperatorContact(operatorKey, validation.data);
        existingKeys.add(dedupeKey);
        importedCount += 1;
      } catch (err) {
        if (err.status === 409) {
          existingKeys.add(dedupeKey);
          skippedCount += 1;
        } else {
          fatalError = err.message || 'Import encountered a server error.';
          break;
        }
      }
    }

    await loadContactsFromApi(null);

    if (!fatalError) {
      try {
        localStorage.setItem(importedFlagKey, 'true');
      } catch {
        // ignore storage quota errors
      }
      setLegacyContactsToImport([]);
      const summary = skippedCount > 0
        ? `Imported ${importedCount} contact(s) (${skippedCount} skipped as duplicates/incomplete).`
        : `Imported ${importedCount} saved contact(s).`;
      flashSuccess(summary);
    } else {
      setActionError(fatalError);
    }
    setIsImporting(false);
  };

  return (
    <div
      id="customer-contacts-section"
      className="section customer-contacts-section"
      style={{
        scrollMarginTop: '90px',
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: '10px',
        padding: '12px 16px',
        margin: '0 0 10px 0',
        boxShadow: '0 2px 4px rgba(0,0,0,0.03)'
      }}
    >
      {/* Section Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--blue)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span>Customer Contacts Section</span>
          <span style={{ fontSize: '10px', fontWeight: '600', color: 'var(--text-muted)', background: 'var(--bg-card2)', border: '1px solid var(--border)', padding: '2px 8px', borderRadius: '12px' }}>
            {opName}
          </span>
          {isLoading && (
            <span style={{ fontSize: '10px', fontWeight: '600', color: 'var(--text-muted)' }}>
              Loading contacts...
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {renewalsEnabled && renewalsUnavailable && (
            <span
              style={{
                fontSize: '10px',
                fontWeight: '600',
                color: '#b45309',
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                padding: '2px 8px',
                borderRadius: '6px'
              }}
            >
              Renewals contacts unavailable
            </span>
          )}
          {legacyContactsToImport.length > 0 && !isLoading && (
            <button
              type="button"
              onClick={handleImportLegacyContacts}
              disabled={isImporting}
              style={{
                background: 'rgba(37, 99, 235, 0.1)',
                border: '1px solid var(--blue)',
                color: 'var(--blue)',
                borderRadius: '6px',
                padding: '3px 9px',
                fontSize: '10px',
                fontWeight: '700',
                cursor: isImporting ? 'wait' : 'pointer',
                opacity: isImporting ? 0.7 : 1
              }}
              title="Import contacts previously saved in this browser"
            >
              {isImporting ? 'Importing...' : `Import my saved contacts (${legacyContactsToImport.length})`}
            </button>
          )}
          {saveSuccessMsg && (
            <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--green)', background: 'rgba(16, 185, 129, 0.15)', padding: '3px 10px', borderRadius: '6px', animation: 'fadeIn 0.2s ease-in' }}>
              ✓ {saveSuccessMsg}
            </span>
          )}
        </div>
      </div>

      {(loadError || actionError) && (
        <div
          role="alert"
          style={{
            marginBottom: '10px',
            padding: '7px 10px',
            borderRadius: '6px',
            background: 'rgba(220, 38, 38, 0.1)',
            border: '1px solid rgba(220, 38, 38, 0.35)',
            color: 'var(--red)',
            fontSize: '10.5px',
            fontWeight: '600',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <span>{loadError || actionError}</span>
          {loadError && (
            <button
              type="button"
              onClick={() => loadContactsFromApi(null)}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                borderRadius: '4px',
                padding: '2px 8px',
                fontSize: '10px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Grid of Business Unit Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
        {BUSINESS_UNITS.map(bu => {
          const contacts = contactsByBU[bu] || [];
          const isAdding = addingToBU === bu;

          return (
            <div
              key={bu}
              style={{
                background: 'var(--bg-card2)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              {/* BU Sub-Group Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {bu}
                </span>
                <span style={{ fontSize: '9px', fontWeight: '700', background: 'var(--bg-card3)', color: 'var(--blue)', border: '1px solid var(--border)', padding: '1px 6px', borderRadius: '10px' }}>
                  {contacts.length} {contacts.length === 1 ? 'Contact' : 'Contacts'}
                </span>
              </div>

              {/* Contacts List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {contacts.map(c => {
                  const isEditing = editingContactId === c.id;

                  if (isEditing) {
                    return (
                      <ContactEditFormRow
                        key={c.id}
                        draft={draftContact}
                        setDraft={setDraftContact}
                        formError={formError}
                        emailError={emailError}
                        isSaving={isSaving}
                        onSave={() => handleSaveContact(bu)}
                        onCancel={handleCancelDraft}
                      />
                    );
                  }

                  return (
                    <div
                      key={c.id}
                      style={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        padding: '8px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                          <div style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-primary)' }}>
                            {c.name}
                          </div>
                          {c.position && (
                            <div style={{ fontSize: '10px', color: 'var(--text-secondary)', fontWeight: '500' }}>
                              {c.position}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                          <span
                            style={{
                              fontSize: '8.5px',
                              fontWeight: '800',
                              padding: '1px 5px',
                              borderRadius: '4px',
                              background: c.decisionAuthority === 'Yes' ? 'rgba(16, 185, 129, 0.15)' : 'var(--bg-card3)',
                              color: c.decisionAuthority === 'Yes' ? 'var(--green)' : 'var(--text-muted)',
                              border: `1px solid ${c.decisionAuthority === 'Yes' ? 'rgba(16, 185, 129, 0.3)' : 'var(--border)'}`
                            }}
                            title="Decision Authority"
                          >
                            Auth: {c.decisionAuthority || 'No'}
                          </span>
                          <button
                            onClick={() => handleStartEdit(bu, c)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--blue)',
                              cursor: 'pointer',
                              fontSize: '11px',
                              padding: '2px 4px'
                            }}
                            title="Edit Contact"
                          >
                            ✏️
                          </button>
                          <button
                            onClick={() => handleDeleteContact(bu, c.id)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--red)',
                              cursor: 'pointer',
                              fontSize: '11px',
                              padding: '2px 4px'
                            }}
                            title="Delete Contact"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>

                      {/* Contact Details */}
                      <div style={{ fontSize: '10px', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '2px' }}>
                        {c.email && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{ color: 'var(--text-muted)', fontSize: '9px' }}>✉</span>
                            <a
                              href={`mailto:${c.email.trim()}`}
                              style={{ color: 'var(--blue)', textDecoration: 'none', fontWeight: '600' }}
                              onMouseOver={(e) => e.currentTarget.style.textDecoration = 'underline'}
                              onMouseOut={(e) => e.currentTarget.style.textDecoration = 'none'}
                            >
                              {c.email.trim()}
                            </a>
                          </div>
                        )}
                        {c.mobile && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{ color: 'var(--text-muted)', fontSize: '9px' }}>📞</span>
                            <span>{c.mobile}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Form row for adding new contact */}
                {isAdding && (
                  <ContactEditFormRow
                    draft={draftContact}
                    setDraft={setDraftContact}
                    formError={formError}
                    emailError={emailError}
                    isSaving={isSaving}
                    onSave={() => handleSaveContact(bu)}
                    onCancel={handleCancelDraft}
                  />
                )}

                {/* Empty State */}
                {contacts.length === 0 && !isAdding && (
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '6px 0' }}>
                    {isLoading ? 'Loading...' : 'No contacts added yet.'}
                  </div>
                )}
              </div>

                {/* Add Contact Button */}
              {!isAdding && (
                <button
                  onClick={() => handleStartAdd(bu)}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px dashed var(--blue)',
                    color: 'var(--blue)',
                    borderRadius: '6px',
                    padding: '5px 10px',
                    fontSize: '10px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px',
                    marginTop: '4px',
                    transition: 'all 0.15s ease'
                  }}
                  onMouseOver={(e) => e.currentTarget.style.background = 'rgba(37, 99, 235, 0.08)'}
                  onMouseOut={(e) => e.currentTarget.style.background = 'var(--bg-card)'}
                >
                  <span>+</span> Add Contact
                </button>
              )}

              {/* Read-only Renewals contacts mapped to this team */}
              {renewalsEnabled && (renewalsByTeam[bu] || []).length > 0 && (
                <div
                  style={{
                    marginTop: '6px',
                    paddingTop: '8px',
                    borderTop: '1px dashed var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: '9px',
                        fontWeight: '700',
                        color: 'var(--text-secondary)',
                        background: 'var(--bg-card3)',
                        border: '1px solid var(--border)',
                        padding: '1px 6px',
                        borderRadius: '4px'
                      }}
                    >
                      From Renewals
                    </span>
                    <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: '600' }}>
                      {(renewalsByTeam[bu] || []).length}
                    </span>
                  </div>
                  {(renewalsByTeam[bu] || []).map(rc => (
                    <RenewalsContactCard key={rc.id} contact={rc} />
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {/* Read-only block for unmapped BUs & account-level contacts from Renewals */}
        {renewalsEnabled && (renewalsByTeam[RENEWALS_OTHER_TEAM] || []).length > 0 && (
          <div
            style={{
              background: 'var(--bg-card2)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '6px', gap: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {RENEWALS_OTHER_TEAM}
              </span>
              <span
                style={{
                  fontSize: '9px',
                  fontWeight: '700',
                  background: 'var(--bg-card3)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border)',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  whiteSpace: 'nowrap'
                }}
              >
                From Renewals · {(renewalsByTeam[RENEWALS_OTHER_TEAM] || []).length}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(renewalsByTeam[RENEWALS_OTHER_TEAM] || []).map(rc => (
                <RenewalsContactCard key={rc.id} contact={rc} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RenewalsContactCard({ contact }) {
  return (
    <div
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: '6px',
        padding: '8px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px' }}>
        <div>
          <div style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-primary)' }}>
            {contact.name}
          </div>
          {contact.position && (
            <div style={{ fontSize: '10px', color: 'var(--text-secondary)', fontWeight: '500' }}>
              {contact.position}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <span
            style={{
              fontSize: '8.5px',
              fontWeight: '700',
              padding: '1px 5px',
              borderRadius: '4px',
              background: 'var(--bg-card3)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border)'
            }}
          >
            From Renewals
          </span>
          {(contact.decisionAuthority === 'Yes' || contact.decisionAuthority === 'No') && (
            <span
              style={{
                fontSize: '8.5px',
                fontWeight: '800',
                padding: '1px 5px',
                borderRadius: '4px',
                background: contact.decisionAuthority === 'Yes' ? 'rgba(16, 185, 129, 0.15)' : 'var(--bg-card3)',
                color: contact.decisionAuthority === 'Yes' ? 'var(--green)' : 'var(--text-muted)',
                border: `1px solid ${contact.decisionAuthority === 'Yes' ? 'rgba(16, 185, 129, 0.3)' : 'var(--border)'}`
              }}
              title="Decision Authority"
            >
              Auth: {contact.decisionAuthority}
            </span>
          )}
        </div>
      </div>

      <div style={{ fontSize: '10px', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '2px' }}>
        {contact.email && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '9px' }}>✉</span>
            <a
              href={`mailto:${contact.email.trim()}`}
              style={{ color: 'var(--blue)', textDecoration: 'none', fontWeight: '600' }}
              onMouseOver={(e) => e.currentTarget.style.textDecoration = 'underline'}
              onMouseOut={(e) => e.currentTarget.style.textDecoration = 'none'}
            >
              {contact.email.trim()}
            </a>
          </div>
        )}
        {contact.mobile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '9px' }}>📞</span>
            <span>{contact.mobile}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function ContactEditFormRow({ draft, setDraft, formError, emailError, isSaving, onSave, onCancel }) {
  if (!draft) return null;

  return (
    <div
      style={{
        background: 'var(--bg-card3)',
        border: '1px solid var(--blue)',
        borderRadius: '6px',
        padding: '10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px'
      }}
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
        <div>
          <label style={{ fontSize: '9px', fontWeight: '700', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
            Contact Name *
          </label>
          <input
            type="text"
            maxLength={CONTACT_FIELD_LIMITS.nameMax}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="e.g. John Doe"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '4px',
              padding: '4px 6px',
              fontSize: '10px',
              color: 'var(--text-primary)'
            }}
          />
        </div>

        <div>
          <label style={{ fontSize: '9px', fontWeight: '700', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
            Position
          </label>
          <input
            type="text"
            maxLength={CONTACT_FIELD_LIMITS.positionMax}
            value={draft.position}
            onChange={(e) => setDraft({ ...draft, position: e.target.value })}
            placeholder="e.g. VP Operations"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '4px',
              padding: '4px 6px',
              fontSize: '10px',
              color: 'var(--text-primary)'
            }}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
        <div>
          <label style={{ fontSize: '9px', fontWeight: '700', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
            Email ID *
          </label>
          <input
            type="email"
            maxLength={CONTACT_FIELD_LIMITS.emailMax}
            value={draft.email}
            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            placeholder="john@operator.com"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              background: 'var(--bg-card)',
              border: emailError ? '1px solid var(--red)' : '1px solid var(--border)',
              borderRadius: '4px',
              padding: '4px 6px',
              fontSize: '10px',
              color: 'var(--text-primary)'
            }}
          />
        </div>

        <div>
          <label style={{ fontSize: '9px', fontWeight: '700', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
            Mobile Number
          </label>
          <input
            type="text"
            maxLength={CONTACT_FIELD_LIMITS.mobileMax}
            value={draft.mobile}
            onChange={(e) => setDraft({ ...draft, mobile: e.target.value })}
            placeholder="+966 50 123 4567"
            style={{
              width: '100%',
              boxSizing: 'border-box',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '4px',
              padding: '4px 6px',
              fontSize: '10px',
              color: 'var(--text-primary)'
            }}
          />
        </div>
      </div>

      <div>
        <label style={{ fontSize: '9px', fontWeight: '700', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
          Decision Authority
        </label>
        <select
          value={draft.decisionAuthority ?? ''}
          onChange={(e) => setDraft({ ...draft, decisionAuthority: e.target.value || null })}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: '4px',
            padding: '4px 6px',
            fontSize: '10px',
            color: 'var(--text-primary)'
          }}
        >
          <option value="Yes">Yes (Decision Maker)</option>
          <option value="No">No</option>
          <option value="">Not specified</option>
        </select>
      </div>

      {(emailError || formError) && (
        <div style={{ fontSize: '9px', color: 'var(--red)', fontWeight: '600' }}>
          {emailError || formError}
        </div>
      )}

      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', marginTop: '2px' }}>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
            borderRadius: '4px',
            padding: '3px 8px',
            fontSize: '9.5px',
            fontWeight: '600',
            cursor: isSaving ? 'not-allowed' : 'pointer'
          }}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={isSaving}
          style={{
            background: 'var(--blue)',
            border: 'none',
            color: '#ffffff',
            borderRadius: '4px',
            padding: '3px 10px',
            fontSize: '9.5px',
            fontWeight: '700',
            cursor: isSaving ? 'wait' : 'pointer',
            opacity: isSaving ? 0.7 : 1
          }}
        >
          {isSaving ? 'Saving...' : 'Save Contact'}
        </button>
      </div>
    </div>
  );
}
