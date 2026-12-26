import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '../../test/utils/test-utils';
import userEvent from '@testing-library/user-event';
import SongList from './SongList';
import { allSongs, basicSong } from '../../test/fixtures/songs';

describe('SongList component', () => {
  const mockOnSelectSong = vi.fn();
  const mockOnNewSong = vi.fn();
  const mockOnDeleteSong = vi.fn();

  const defaultProps = {
    songs: allSongs,
    onSelectSong: mockOnSelectSong,
    onNewSong: mockOnNewSong,
    onDeleteSong: mockOnDeleteSong,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render list of songs', () => {
    render(<SongList {...defaultProps} />);
    
    // Check that at least some songs are rendered
    expect(screen.getByText('Test Song')).toBeInTheDocument();
    // Note: Test Artist appears multiple times in fixture, so we just check it exists
    const artists = screen.getAllByText(/Test Artist/);
    expect(artists.length).toBeGreaterThan(0);
  });

  it('should call onNewSong when New Song button clicked', async () => {
    const user = userEvent.setup();
    render(<SongList {...defaultProps} />);
    
    const newButton = screen.getByText(/new song/i);
    await user.click(newButton);
    
    expect(mockOnNewSong).toHaveBeenCalled();
  });

  it('should call onSelectSong when song is clicked', async () => {
    const user = userEvent.setup();
    render(<SongList {...defaultProps} />);
    
    const song = screen.getByText('Test Song');
    await user.click(song);
    
    expect(mockOnSelectSong).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Test Song',
      })
    );
  });

  it('should show empty state when no songs', () => {
    render(<SongList {...defaultProps} songs={[]} />);
    
    expect(screen.getByText(/no songs/i)).toBeInTheDocument();
  });

  it('should display song count', () => {
    render(<SongList {...defaultProps} />);
    
    expect(screen.getByText(new RegExp(`${allSongs.length}.*song`, 'i'))).toBeInTheDocument();
  });

  it('should not show the owner email on song cards', () => {
    const song = { ...basicSong, ownerEmail: 'someone@example.com' };
    render(<SongList {...defaultProps} songs={[song]} />);

    expect(screen.getByText('Test Song')).toBeInTheDocument();
    expect(screen.queryByText(/someone@example\.com/)).not.toBeInTheDocument();
  });

  it('should switch between cards and list views', async () => {
    const user = userEvent.setup();
    render(<SongList {...defaultProps} />);

    expect(screen.getByText('Test Song').closest('.song-card')).toBeTruthy();

    await user.click(screen.getByLabelText('List view'));
    expect(screen.getByText('Test Song').closest('.song-row')).toBeTruthy();

    await user.click(screen.getByLabelText('Cards view'));
    expect(screen.getByText('Test Song').closest('.song-card')).toBeTruthy();
  });

  it('should paginate long lists and reset when searching', async () => {
    const user = userEvent.setup();
    render(<SongList {...defaultProps} pageSize={2} />);

    const pageCount = Math.ceil(allSongs.length / 2);
    expect(screen.getByText(`Page 1 of ${pageCount}`)).toBeInTheDocument();

    await user.click(screen.getByLabelText('Next page'));
    expect(screen.getByText(`Page 2 of ${pageCount}`)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/search songs/i), 'Test Song');
    // filtered down to a single page -> pager disappears
    expect(screen.queryByText(new RegExp(`Page 2 of`))).not.toBeInTheDocument();
  });
});

