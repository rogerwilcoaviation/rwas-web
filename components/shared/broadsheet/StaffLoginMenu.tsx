'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';

export default function StaffLoginMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="bs-staff-menu">
      <button
        ref={triggerRef}
        type="button"
        className="bs-footer__policy-link bs-staff-menu__trigger"
        aria-controls={panelId}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        Staff Login <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        <nav
          id={panelId}
          aria-label="Staff login destinations"
          className="bs-staff-menu__popover"
        >
          <a
            href="https://qmx.rogerwilcoaviation.com"
            className="bs-staff-menu__item"
            onClick={() => setOpen(false)}
          >
            <span className="bs-staff-menu__title">RWASSIWOS</span>
            <span className="bs-staff-menu__sub">
              Super Intelligence Work Order System
            </span>
          </a>
          <a
            href="https://wiring-staff.rwas.team/panel"
            className="bs-staff-menu__item"
            onClick={() => setOpen(false)}
          >
            <span className="bs-staff-menu__title">Panel Planner</span>
            <span className="bs-staff-menu__sub">
              Employee Panel Design Studio
            </span>
          </a>
          <a
            href="https://wiring-staff.rwas.team/protected-projects"
            className="bs-staff-menu__item"
            onClick={() => setOpen(false)}
          >
            <span className="bs-staff-menu__title">Wiring Planner</span>
            <span className="bs-staff-menu__sub">
              Employee Wiring Projects &amp; Editor
            </span>
          </a>
          <Link
            href="/seller-review"
            className="bs-staff-menu__item"
            onClick={() => setOpen(false)}
          >
            <span className="bs-staff-menu__title">Seller Review</span>
            <span className="bs-staff-menu__sub">
              Aircraft Exchange Staff Review
            </span>
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
