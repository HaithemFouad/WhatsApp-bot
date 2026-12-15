import { GroupBulkController, normalizeParticipantId } from './group-bulk.controller';
import type { GroupService } from './group.service';

describe('GroupBulkController', () => {
  it('normalizes bare phone numbers to @c.us and preserves @lid/@c.us', () => {
    expect(normalizeParticipantId('+20 100 123 4567')).toBe('201001234567@c.us');
    expect(normalizeParticipantId('201001234567@c.us')).toBe('201001234567@c.us');
    expect(normalizeParticipantId('123456@lid')).toBe('123456@lid');
  });

  it('removes participants across multiple specified groups and collects partial failures', async () => {
    const groupService = {
      getGroups: jest.fn(),
      removeParticipants: jest
        .fn()
        .mockResolvedValueOnce([{ id: '201001234567@c.us', status: 200 }])
        .mockRejectedValueOnce(new Error('Not group admin')),
    } as unknown as GroupService;

    const controller = new GroupBulkController(groupService);
    const res = await controller.bulkRemoveParticipants('sess-1', {
      participants: ['201001234567', '201112223333@c.us'],
      groupIds: ['111@g.us', '222@g.us'],
    });

    expect(res.totalGroups).toBe(2);
    expect(res.participants).toEqual(['201001234567@c.us', '201112223333@c.us']);
    expect(res.removedFrom).toHaveLength(1);
    expect(res.failedGroups).toEqual([{ groupId: '222@g.us', error: 'Not group admin' }]);
  });
});
