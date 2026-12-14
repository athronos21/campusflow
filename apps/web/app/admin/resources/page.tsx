'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState, EmptyState } from '@/components/ui/state-views';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api-client';
import { BookOpenCheck, CheckCircle2, ExternalLink, XCircle } from 'lucide-react';

interface PendingResource {
  id: string;
  title: string;
  description: string | null;
  department: string;
  courseCode: string;
  resourceType: string;
  fileUrl: string;
  campusId: string;
  createdAt: string;
  uploader?: {
    displayName: string;
    email: string | null;
  };
}

export default function AdminResourcesPage() {
  const { toast } = useToast();
  const [resources, setResources] = useState<PendingResource[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [actionId, setActionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await apiClient<PendingResource[]>('/learning/resources/pending');
      setResources(data);
    } catch (err) {
      toast({
        title: 'Could not load pending resources',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (resource: PendingResource, approved: boolean) => {
    setActionId(resource.id);
    try {
      await apiClient(`/learning/resources/${resource.id}/approval`, {
        method: 'PATCH',
        body: JSON.stringify({ approved }),
      });
      toast({
        title: approved ? 'Resource approved' : 'Resource rejected',
        description: `"${resource.title}" ${approved ? 'is now visible to students.' : 'will not be published.'}`,
        variant: 'success',
      });
      setResources((current) => current.filter((item) => item.id !== resource.id));
    } catch (err) {
      toast({
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'error',
      });
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Study Material Approvals"
        description="Student uploads are hidden until reviewed. Approve trustworthy notes and past exams; reject unsafe or off-topic links."
        badge={
          <Badge variant="warning">
            <BookOpenCheck className="w-3 h-3" /> {resources.length} pending
          </Badge>
        }
        action={
          <Button variant="outline" size="sm" onClick={load} disabled={isLoading}>
            Refresh
          </Button>
        }
      />

      {isLoading ? (
        <LoadingState label="Loading pending uploads…" count={2} />
      ) : resources.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="w-5 h-5" />}
          title="Nothing awaiting review"
          description="New student uploads will appear here for approval."
        />
      ) : (
        <div className="space-y-3">
          {resources.map((resource) => (
            <Card key={resource.id} className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-foreground">{resource.title}</h3>
                    <Badge variant="muted">{resource.courseCode}</Badge>
                    <Badge variant="outline">{resource.resourceType.replace(/_/g, ' ')}</Badge>
                  </div>
                  {resource.description && (
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {resource.description}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {resource.department} · uploaded by{' '}
                    {resource.uploader?.displayName ?? 'unknown'} ·{' '}
                    {new Date(resource.createdAt).toLocaleString()}
                  </p>
                  <a
                    href={resource.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    Open file <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    onClick={() => decide(resource, true)}
                    disabled={actionId === resource.id}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => decide(resource, false)}
                    disabled={actionId === resource.id}
                  >
                    <XCircle className="w-4 h-4" />
                    Reject
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}