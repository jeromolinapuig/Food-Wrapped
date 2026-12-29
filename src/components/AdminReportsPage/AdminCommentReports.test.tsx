import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminCommentReports } from './AdminCommentReports';
const { from, rpc, safety, general, inspect } = vi.hoisted(()=>({from:vi.fn(),rpc:vi.fn(),safety:vi.fn(),general:vi.fn(),inspect:vi.fn()}));
vi.mock('../../lib/supabaseClient',()=>({supabase:{from,rpc}}));
const item={id:'safety-report',comment_id:'comment-id',reporter_id:'reporter',reason:'child_safety',details:null,created_at:'2026-01-01'};
beforeEach(()=>{
  vi.clearAllMocks(); safety.mockResolvedValue({data:[item],error:null});general.mockResolvedValue({data:[],error:null});
  inspect.mockResolvedValue({data:{id:item.comment_id,body:'Synthetic review'},error:null});
  from.mockImplementation((table:string)=>table==='comment_reports'?{select:()=>({eq:()=>({eq:()=>({order:()=>({limit:safety})}),neq:()=>({order:()=>({limit:general})})})})}:{select:()=>({eq:()=>({maybeSingle:inspect})})});
});
describe('comment report moderation',()=>{
  it('only removes a reviewed comment after confirmation and verified RPC',async()=>{
    rpc.mockResolvedValue({data:true,error:null});
    render(<AdminCommentReports/>);
    fireEvent.click(await screen.findByRole('button',{name:'legal.reviewComment'}));
    expect(await screen.findByText('Synthetic review')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'legal.removeCommentAction'}));
    expect(rpc).not.toHaveBeenCalled();
    safety.mockResolvedValue({data:[],error:null});
    fireEvent.click(screen.getByRole('button',{name:'legal.removeCommentAction'}));
    await waitFor(()=>expect(rpc).toHaveBeenCalledWith('moderate_comment_report',{p_report_id:item.id,p_action:'remove'}));
    expect(await screen.findByText('legal.adminNoReports')).toBeInTheDocument();
  });
  it('keeps report open if RPC does not acknowledge the operation',async()=>{
    rpc.mockResolvedValue({data:false,error:null});
    render(<AdminCommentReports/>);
    fireEvent.click(await screen.findByRole('button',{name:'legal.reviewComment'}));
    fireEvent.click(await screen.findByRole('button',{name:'legal.adminDismiss'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('legal.adminReportsError');
    expect(screen.getByText('Synthetic review')).toBeInTheDocument();
  });
});
