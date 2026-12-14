'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadingState, EmptyState } from '@/components/ui/state-views';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api-client';
import { Megaphone, Send, Trash2 } from 'lucide-react';

interface Campus {
  id: string;
  name: string;
}

interface Announcement {
  id: string;
  campusId: string;
  title: string;
  content: string;
  publisher: string;
  publishedAt: string;
  expiresAt: string | null;
  createdAt: string;
}

export default function AdminAnnouncementsPage() {
  const { toast } = useToast();
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [campusId, setCampusId] = useState<string>('');
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  useEffect(() => {
    apiClient<Campus[]>('/campuses')
      .then((list) => {
        setCampuses(list);
        if (list[0]) setCampusId(list[0].id);
      })
      .catch(() => setCampuses([]));
  }, []);

  const load = useCallback(
    async (targetCampusId: string) => {
      if (!targetCampusId) return;
      setIsLoading(true);
      try {
        const data = await apiClient<Announcement[]>(
          `/announcements?campusId=${encodeURIComponent(targetCampusId)}&includeExpired=true`,
        );
        setAnnouncements(data);
      } catch (err) {
        toast({
          title: 'Could not load announcements',
          description: err instanceof Error ? err.message : 'Unknown error',
          variant: 'error',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    if (campusId) load(campusId);
  }, [campusId, load]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!campusId) {
      toast({ title: 'Select a campus first', variant: 'warning' });
      return;
    }
    if (!title.trim() || !body.trim()) {
      toast({ title: 'Title and body are required', variant: 'warning' });
      return;
    }

    setIsSubmitting(true);
    try {
      await apiClient('/announcements', {
        method: 'POST',
        body: JSON.stringify({
          campusId,
          title: title.trim(),
          body: body.trim(),
          ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
        }),
      });
      toast({ title: 'Announcement published', variant: 'success' });
      setTitle('');
      setBody('');
      setExpiresAt('');
      await load(campusId);
    } catch (err) {
      toast({
        title: 'Publish failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await apiClient(`/announcements/${id}`, { method: 'DELETE' });
      toast({ title: 'Announcement deleted', variant: 'success' });
      await load(campusId);
    } catch (err) {
      toast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const isExpired = (value: string | null) => !!value && new Date(value).getTime() < Date.now();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campus Announcements"
        description="Publish administrative notices to students and staff. Expired notices are hidden from the directory and mobile app."
        badge={<Badge variant="info"><Megaphone className="w-3 h-3" /> Notices</Badge>}
        action={
          <select
            value={campusId}
            onChange={(event) => setCampusId(event.target.value)}
            className="h-9 rounded-md border border-border bg-background px-3 text-sm"
            aria-label="Campus"
          >
            {campuses.map((campus) => (
              <option key={campus.id} value={campus.id}>
                {campus.name}
              </option>
            ))}
          </select>
        }
      />

      <Card className="p-5 space-y-4">
        <h2 className="font-display text-lg font-bold">Publish a notice</h2>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="announcement-title">Title</Label>
            <Input
              id="announcement-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Mid-semester examination timetable published"
              maxLength={200}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="announcement-body">Body</Label>
            <textarea
              id="announcement-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={5}
              maxLength={10000}
              placeholder="Full announcement text visible to students."
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div className="space-y-1.5 max-w-xs">
            <Label htmlFor="announcement-expiry">Expires at (optional)</Label>
            <Input
              id="announcement-expiry"
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </div>
          <Button type="submit" disabled={isSubmitting}>
            <Send className="w-4 h-4" />
            {isSubmitting ? 'Publishing…' : 'Publish announcement'}
          </Button>
        </form>
      </Card>

      {isLoading ? (
        <LoadingState label="Loading announcements…" count={2} />
      ) : announcements.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="w-5 h-5" />}
          title="No announcements yet"
          description="Published notices for this campus will appear here."
        />
      ) : (
        <div className="space-y-3">
          {announcements.map((announcement) => (
            <Card key={announcement.id} className="p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-foreground">{announcement.title}</h3>
                    {isExpired(announcement.expiresAt) ? (
                      <Badge variant="muted">Expired</Badge>
                    ) : (
                      <Badge variant="success">Active</Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground whitespace-pre-line line-clamp-3">
                    {announcement.content}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {announcement.publisher} · published{' '}
                    {new Date(announcement.publishedAt || announcement.createdAt).toLocaleString()}
                    {announcement.expiresAt
                      ? ` · expires ${new Date(announcement.expiresAt).toLocaleString()}`
                      : ''}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDelete(announcement.id)}
                  disabled={deletingId === announcement.id}
                >
                  <Trash2 className="w-4 h-4" />
                  {deletingId === announcement.id ? 'Deleting…' : 'Delete'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}