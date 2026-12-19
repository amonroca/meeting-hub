import { describe, expect, it, vi } from 'vitest'
import { getOrganizationMinutesPrompt } from '../../../supabase/functions/_shared/minutesPrompt.ts'

describe('getOrganizationMinutesPrompt', () => {
  it('loads the prompt only for the authenticated organization', async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { minutes_prompt: 'organization prompt' } }),
    }
    const client = { from: vi.fn(() => query) }

    await expect(getOrganizationMinutesPrompt(client, 'organization-B')).resolves.toBe('organization prompt')
    expect(client.from).toHaveBeenCalledWith('organization_settings')
    expect(query.select).toHaveBeenCalledWith('minutes_prompt')
    expect(query.eq).toHaveBeenCalledWith('organization_id', 'organization-B')
  })

  it('does not use a prompt when no settings row exists', async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null }),
    }

    await expect(getOrganizationMinutesPrompt({ from: () => query }, 'organization-B')).resolves.toBeUndefined()
  })
})
