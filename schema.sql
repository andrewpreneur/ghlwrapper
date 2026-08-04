--
-- PostgreSQL database dump
--

\restrict kBAXGxhoW8NMJTcWj7moYPmsWKH0NFQQ5JeebxQcHOjFCVIJeASSxFWWxl1dEQn


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_settings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    setting_name character varying(255) NOT NULL,
    setting_value text,
    data_type character varying(50),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: appointment_reminders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.appointment_reminders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    appointment_id character varying(255) NOT NULL,
    reminder_type character varying(50),
    send_date timestamp with time zone NOT NULL,
    actual_send_time timestamp with time zone,
    status character varying(50) DEFAULT 'Pending'::character varying,
    message_id character varying(255),
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    action character varying(100) NOT NULL,
    resource_type character varying(100) DEFAULT 'unknown'::character varying NOT NULL,
    resource_id uuid,
    old_value text,
    new_value text,
    "timestamp" timestamp with time zone DEFAULT now() NOT NULL,
    ip_address character varying(50)
);


--
-- Name: clinics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinics (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(255) NOT NULL,
    city character varying(100),
    state character varying(50),
    is_primary boolean DEFAULT false,
    email character varying(255),
    phone character varying(50),
    address_street character varying(255),
    zip character varying(20),
    director_name character varying(255),
    director_email character varying(255),
    revenue_goal numeric(12,2),
    status character varying(50) DEFAULT 'active'::character varying,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    features jsonb
);


--
-- Name: communication_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.communication_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_name character varying(255) NOT NULL,
    template_type character varying(50),
    trigger_type character varying(100),
    message_content text NOT NULL,
    variables jsonb,
    active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: contact_lists; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_lists (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    clinic_id uuid,
    name text NOT NULL,
    filters jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100) NOT NULL,
    date_of_birth date,
    email character varying(255),
    primary_phone character varying(20),
    alternate_phone character varying(20),
    address_street character varying(255),
    address_city character varying(100),
    address_state character varying(50),
    address_zip character varying(20),
    address_country character varying(100),
    preferred_contact_method character varying(50),
    timezone character varying(50),
    status character varying(50) DEFAULT 'Active'::character varying,
    ghl_contact_id character varying(255),
    tags text[] DEFAULT '{}'::text[],
    deleted_at timestamp with time zone,
    deleted_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    clinic_id uuid,
    sex character varying(20)
);


--
-- Name: crm_link_patterns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_link_patterns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    link_key character varying(100) NOT NULL,
    label character varying(255) NOT NULL,
    context character varying(50) NOT NULL,
    url_template text NOT NULL,
    sort_order integer DEFAULT 0,
    enabled boolean DEFAULT true,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: daily_revenue_summary; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_revenue_summary (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    summary_date date NOT NULL,
    total_revenue numeric(12,2),
    appointment_count integer,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: flow_run_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.flow_run_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    run_id uuid NOT NULL,
    step_id text,
    action text NOT NULL,
    status text NOT NULL,
    detail text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: flow_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.flow_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    flow_id uuid NOT NULL,
    clinic_id uuid,
    contact_id uuid NOT NULL,
    status text DEFAULT 'running'::text NOT NULL,
    pointer jsonb DEFAULT '[0]'::jsonb NOT NULL,
    next_run_at timestamp with time zone DEFAULT now() NOT NULL,
    error text,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone
);


--
-- Name: flows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.flows (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    clinic_id uuid,
    name text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    definition jsonb DEFAULT '{"steps": [], "trigger": "manual"}'::jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ghl_appointments_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ghl_appointments_cache (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ghl_event_id character varying(255) NOT NULL,
    contact_id uuid,
    ghl_contact_id character varying(255),
    treatment_type character varying(100),
    appointment_date date NOT NULL,
    appointment_time time without time zone,
    duration_minutes integer,
    status character varying(50),
    arrival_status character varying(50),
    provider_name character varying(255),
    calendar_id character varying(255),
    notes text,
    synced_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    provider_user_id text,
    clinic_id uuid
);


--
-- Name: ghl_invoices_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ghl_invoices_cache (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ghl_invoice_id character varying(255) NOT NULL,
    contact_id uuid,
    ghl_contact_id character varying(255),
    appointment_id character varying(255),
    treatment_note_id uuid,
    invoice_number character varying(100),
    amount numeric(10,2),
    status character varying(50),
    due_date date,
    paid_date date,
    synced_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    clinic_id uuid,
    contact_name text,
    line_items jsonb,
    currency text,
    issue_date date
);


--
-- Name: ghl_orders_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ghl_orders_cache (
    ghl_order_id text NOT NULL,
    clinic_id uuid,
    ghl_contact_id text,
    contact_id uuid,
    contact_name text,
    amount numeric,
    subtotal numeric,
    discount numeric,
    currency text,
    status text,
    payment_status text,
    total_products integer,
    source_name text,
    created_at_ghl timestamp with time zone,
    raw jsonb,
    synced_at timestamp with time zone DEFAULT now()
);


--
-- Name: ghl_subscriptions_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ghl_subscriptions_cache (
    ghl_subscription_id text NOT NULL,
    ghl_contact_id text,
    contact_id uuid,
    title text,
    amount numeric,
    currency text,
    "interval" text,
    status text,
    raw jsonb,
    synced_at timestamp with time zone DEFAULT now()
);


--
-- Name: ghl_sync_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ghl_sync_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sync_date timestamp with time zone NOT NULL,
    records_synced integer,
    status character varying(50),
    error_message text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: ghl_transactions_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ghl_transactions_cache (
    ghl_transaction_id text NOT NULL,
    clinic_id uuid,
    ghl_contact_id text,
    contact_id uuid,
    amount numeric,
    currency text,
    status text,
    payment_method text,
    entity_type text,
    created_at_ghl timestamp with time zone,
    raw jsonb,
    synced_at timestamp with time zone DEFAULT now(),
    contact_name text,
    source_name text
);


--
-- Name: ghl_users_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ghl_users_cache (
    ghl_user_id text NOT NULL,
    name text,
    email text,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: ghl_webhook_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ghl_webhook_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    webhook_type character varying(100),
    contact_id character varying(255),
    order_id character varying(255),
    event_type character varying(50),
    payload jsonb,
    processed boolean DEFAULT false,
    processed_at timestamp with time zone,
    received_at timestamp with time zone DEFAULT now(),
    error_message text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: integrations_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.integrations_config (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    integration_name character varying(100) NOT NULL,
    api_key character varying(1000),
    api_secret character varying(1000),
    status character varying(50) DEFAULT 'disconnected'::character varying,
    user_id uuid,
    last_sync timestamp with time zone,
    webhook_url character varying(500),
    config_data jsonb DEFAULT '{}'::jsonb,
    updated_at timestamp with time zone DEFAULT now(),
    clinic_id uuid
);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ghl_invoice_id character varying(255),
    contact_id uuid NOT NULL,
    amount numeric(10,2) NOT NULL,
    payment_date date NOT NULL,
    payment_method character varying(50),
    reference_number character varying(255),
    notes text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refresh_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    token_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    role_id uuid NOT NULL,
    module_name character varying(100) NOT NULL,
    action character varying(50) NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: user_locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_locations (
    user_id uuid NOT NULL,
    clinic_id uuid NOT NULL
);


--
-- Name: user_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(255) NOT NULL,
    full_name character varying(255),
    phone character varying(20),
    timezone character varying(50),
    role character varying(50) DEFAULT 'Staff'::character varying NOT NULL,
    practice_id uuid,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    role_name character varying(100) NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: user_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    session_token character varying(500) NOT NULL,
    login_time timestamp with time zone DEFAULT now() NOT NULL,
    last_activity timestamp with time zone DEFAULT now() NOT NULL,
    logout_time timestamp with time zone,
    ip_address character varying(50),
    device_info text
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    role text DEFAULT 'Staff'::text NOT NULL,
    full_name text,
    totp_secret text,
    totp_enabled boolean DEFAULT false,
    last_login timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: admin_settings admin_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_settings
    ADD CONSTRAINT admin_settings_pkey PRIMARY KEY (id);


--
-- Name: admin_settings admin_settings_setting_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_settings
    ADD CONSTRAINT admin_settings_setting_name_key UNIQUE (setting_name);


--
-- Name: appointment_reminders appointment_reminders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_reminders
    ADD CONSTRAINT appointment_reminders_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: clinics clinics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinics
    ADD CONSTRAINT clinics_pkey PRIMARY KEY (id);


--
-- Name: communication_templates communication_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.communication_templates
    ADD CONSTRAINT communication_templates_pkey PRIMARY KEY (id);


--
-- Name: contact_lists contact_lists_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_lists
    ADD CONSTRAINT contact_lists_pkey PRIMARY KEY (id);


--
-- Name: crm_link_patterns crm_link_patterns_link_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_link_patterns
    ADD CONSTRAINT crm_link_patterns_link_key_key UNIQUE (link_key);


--
-- Name: crm_link_patterns crm_link_patterns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_link_patterns
    ADD CONSTRAINT crm_link_patterns_pkey PRIMARY KEY (id);


--
-- Name: daily_revenue_summary daily_revenue_summary_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_revenue_summary
    ADD CONSTRAINT daily_revenue_summary_pkey PRIMARY KEY (id);


--
-- Name: daily_revenue_summary daily_revenue_summary_summary_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_revenue_summary
    ADD CONSTRAINT daily_revenue_summary_summary_date_key UNIQUE (summary_date);


--
-- Name: flow_run_logs flow_run_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flow_run_logs
    ADD CONSTRAINT flow_run_logs_pkey PRIMARY KEY (id);


--
-- Name: flow_runs flow_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flow_runs
    ADD CONSTRAINT flow_runs_pkey PRIMARY KEY (id);


--
-- Name: flows flows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flows
    ADD CONSTRAINT flows_pkey PRIMARY KEY (id);


--
-- Name: ghl_appointments_cache ghl_appointments_cache_ghl_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_appointments_cache
    ADD CONSTRAINT ghl_appointments_cache_ghl_event_id_key UNIQUE (ghl_event_id);


--
-- Name: ghl_appointments_cache ghl_appointments_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_appointments_cache
    ADD CONSTRAINT ghl_appointments_cache_pkey PRIMARY KEY (id);


--
-- Name: ghl_invoices_cache ghl_invoices_cache_ghl_invoice_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_invoices_cache
    ADD CONSTRAINT ghl_invoices_cache_ghl_invoice_id_key UNIQUE (ghl_invoice_id);


--
-- Name: ghl_invoices_cache ghl_invoices_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_invoices_cache
    ADD CONSTRAINT ghl_invoices_cache_pkey PRIMARY KEY (id);


--
-- Name: ghl_orders_cache ghl_orders_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_orders_cache
    ADD CONSTRAINT ghl_orders_cache_pkey PRIMARY KEY (ghl_order_id);


--
-- Name: ghl_subscriptions_cache ghl_subscriptions_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_subscriptions_cache
    ADD CONSTRAINT ghl_subscriptions_cache_pkey PRIMARY KEY (ghl_subscription_id);


--
-- Name: ghl_sync_log ghl_sync_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_sync_log
    ADD CONSTRAINT ghl_sync_log_pkey PRIMARY KEY (id);


--
-- Name: ghl_transactions_cache ghl_transactions_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_transactions_cache
    ADD CONSTRAINT ghl_transactions_cache_pkey PRIMARY KEY (ghl_transaction_id);


--
-- Name: ghl_users_cache ghl_users_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_users_cache
    ADD CONSTRAINT ghl_users_cache_pkey PRIMARY KEY (ghl_user_id);


--
-- Name: ghl_webhook_logs ghl_webhook_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_webhook_logs
    ADD CONSTRAINT ghl_webhook_logs_pkey PRIMARY KEY (id);


--
-- Name: integrations_config integrations_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.integrations_config
    ADD CONSTRAINT integrations_config_pkey PRIMARY KEY (id);


--
-- Name: contacts patients_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT patients_email_key UNIQUE (email);


--
-- Name: contacts patients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT patients_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: refresh_tokens refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: refresh_tokens refresh_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_role_id_module_name_action_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_module_name_action_key UNIQUE (role_id, module_name, action);


--
-- Name: user_locations user_locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_locations
    ADD CONSTRAINT user_locations_pkey PRIMARY KEY (user_id, clinic_id);


--
-- Name: user_profiles user_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profiles
    ADD CONSTRAINT user_profiles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_role_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_role_name_key UNIQUE (role_name);


--
-- Name: user_sessions user_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (id);


--
-- Name: user_sessions user_sessions_session_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_session_token_key UNIQUE (session_token);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: contact_lists_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_lists_user_idx ON public.contact_lists USING btree (user_id);


--
-- Name: flow_runs_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX flow_runs_due_idx ON public.flow_runs USING btree (status, next_run_at);


--
-- Name: ghl_appointments_clinic_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ghl_appointments_clinic_idx ON public.ghl_appointments_cache USING btree (clinic_id);


--
-- Name: ghl_orders_clinic_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ghl_orders_clinic_idx ON public.ghl_orders_cache USING btree (clinic_id);


--
-- Name: ghl_subscriptions_contact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ghl_subscriptions_contact_idx ON public.ghl_subscriptions_cache USING btree (contact_id);


--
-- Name: ghl_transactions_clinic_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ghl_transactions_clinic_idx ON public.ghl_transactions_cache USING btree (clinic_id);


--
-- Name: idx_audit_logs_resource; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_resource ON public.audit_logs USING btree (resource_type, resource_id);


--
-- Name: idx_audit_logs_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_time ON public.audit_logs USING btree ("timestamp");


--
-- Name: idx_audit_logs_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_user ON public.audit_logs USING btree (user_id);


--
-- Name: idx_ghl_appts_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ghl_appts_date ON public.ghl_appointments_cache USING btree (appointment_date);


--
-- Name: idx_ghl_appts_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ghl_appts_patient ON public.ghl_appointments_cache USING btree (contact_id);


--
-- Name: idx_ghl_invoices_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ghl_invoices_patient ON public.ghl_invoices_cache USING btree (contact_id);


--
-- Name: idx_patients_clinic; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patients_clinic ON public.contacts USING btree (clinic_id);


--
-- Name: idx_patients_deleted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patients_deleted ON public.contacts USING btree (deleted_at);


--
-- Name: idx_patients_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patients_email ON public.contacts USING btree (email);


--
-- Name: idx_patients_ghl_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patients_ghl_id ON public.contacts USING btree (ghl_contact_id);


--
-- Name: idx_patients_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patients_phone ON public.contacts USING btree (primary_phone);


--
-- Name: idx_patients_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patients_status ON public.contacts USING btree (status);


--
-- Name: idx_refresh_tokens_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_refresh_tokens_hash ON public.refresh_tokens USING btree (token_hash);


--
-- Name: idx_refresh_tokens_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_refresh_tokens_user ON public.refresh_tokens USING btree (user_id);


--
-- Name: idx_users_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_email ON public.users USING btree (email);


--
-- Name: idx_webhook_logs_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_webhook_logs_type ON public.ghl_webhook_logs USING btree (webhook_type);


--
-- Name: integrations_config_name_clinic_uidx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX integrations_config_name_clinic_uidx ON public.integrations_config USING btree (integration_name, clinic_id);


--
-- Name: flow_run_logs flow_run_logs_run_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flow_run_logs
    ADD CONSTRAINT flow_run_logs_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.flow_runs(id) ON DELETE CASCADE;


--
-- Name: flow_runs flow_runs_flow_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flow_runs
    ADD CONSTRAINT flow_runs_flow_id_fkey FOREIGN KEY (flow_id) REFERENCES public.flows(id) ON DELETE CASCADE;


--
-- Name: ghl_appointments_cache ghl_appointments_cache_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_appointments_cache
    ADD CONSTRAINT ghl_appointments_cache_patient_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL;


--
-- Name: ghl_invoices_cache ghl_invoices_cache_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ghl_invoices_cache
    ADD CONSTRAINT ghl_invoices_cache_patient_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL;


--
-- Name: contacts patients_clinic_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT patients_clinic_id_fkey FOREIGN KEY (clinic_id) REFERENCES public.clinics(id) ON DELETE SET NULL;


--
-- Name: payments payments_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_patient_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE;


--
-- Name: refresh_tokens refresh_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refresh_tokens
    ADD CONSTRAINT refresh_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.user_roles(id) ON DELETE CASCADE;


--
-- Name: contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: contacts emr_api_patients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY emr_api_patients ON public.contacts TO emr_api USING (true) WITH CHECK (true);


--
-- PostgreSQL database dump complete
--

\unrestrict kBAXGxhoW8NMJTcWj7moYPmsWKH0NFQQ5JeebxQcHOjFCVIJeASSxFWWxl1dEQn

