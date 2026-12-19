import { integrationUnavailableResponse } from '../_shared/integrationAvailability.ts'

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve((request: Request) => integrationUnavailableResponse(request, corsHeaders))
