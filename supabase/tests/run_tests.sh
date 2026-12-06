#!/bin/bash
P="psql -h /tmp/pgt -p 5544 -U postgres -q"
$P -d postgres -c "drop database if exists t" -c "create database t" >/dev/null 2>&1
P="$P -d t -v ON_ERROR_STOP=1"
$P -f supabase/tests/00_local_auth_stub.sql || exit 1
for f in supabase/migrations/*.sql; do $P -f $f || { echo "MIGRATION FAILED $f"; exit 1; }; done
$P -f supabase/tests/10_rls_tests.sql 2>&1 | grep -v '^$' | grep -v '^-*$' | grep -v 'expect_\|^(1 row)\|^ *$'
